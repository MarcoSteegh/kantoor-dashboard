<?php
declare(strict_types=1);

/**
 * scripts/api-integration.php
 *
 * HTTP-integratietests voor de API tegen een echte MySQL-database.
 * Vereist een draaiende PHP-server (php -S 127.0.0.1:8080) met KANTOOR_ENV_FILE
 * die naar een (test-)omgeving verwijst.
 *
 * BELANGRIJK: zonder KANTOOR_ENV_FILE leest api/config.php de project-.env en
 * koppelt de server aan de LIVE database — login met testwachtwoord faalt dan.
 * Een preflight-check vangt dit af vóór de tests beginnen.
 *
 * Gebruik:
 *   php scripts/api-integration.php [base-url]
 *   (base-url default: http://127.0.0.1:8080)
 *
 * Exit-code 0 = alle tests geslaagd, 1 = minimaal één test gefaald.
 */

error_reporting(E_ALL);

const DEFAULT_BASE_URL = 'http://127.0.0.1:8080';

// Vast TOTP-testgeheim voor de testbeheerder (zie api-integration-setup.php).
// Must match TEST_TOTP_SECRET in scripts/api-integration-setup.php en e2e/totp.ts.
const TEST_TOTP_SECRET = 'KANTOOR2FATESTSEEDABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

require_once __DIR__ . '/../api/totp.php';
require_once __DIR__ . '/../vendor/autoload.php';

use PhpOffice\PhpWord\IOFactory as WordIOFactory;

// ---------------------------------------------------------------- ApiClient

final class ApiClient {
    private string $csrfToken = '';
    private string $cookieJar;

    public function __construct(private readonly string $baseUrl) {
        $this->cookieJar = tempnam(sys_get_temp_dir(), 'api-test-cookie');
    }

    public function __destruct() {
        @unlink($this->cookieJar);
    }

    /**
     * Log in en bewaar het CSRF-token voor muterende requests.
     * Beheerders doorlopen automatisch de MFA-stap: bij een enroll-response wordt
     * het meegegeven geheim gebruikt, anders de meegegeven $mfaSecret (of het vaste
     * TEST_TOTP_SECRET voor de vooraf ingeschreven testbeheerder).
     */
    public function login(string $name, string $password, ?string $mfaSecret = null): array {
        $response = $this->request('POST', '/api/login.php', ['name' => $name, 'password' => $password], false);
        $json = $response['json'];
        if (($json['ok'] ?? null) === true && !empty($json['mfaRequired'])) {
            $secret = $mfaSecret
                ?? (is_string($json['secret'] ?? null) ? $json['secret'] : '')
                ?? '';
            if ($secret === '') $secret = TEST_TOTP_SECRET;
            $response = $this->request('POST', '/api/login.php', [
                'action' => 'mfa',
                'mfaToken' => (string)($json['mfaToken'] ?? ''),
                'code' => totpCurrentCode($secret),
            ], false);
            $json = $response['json'];
        }
        $token = $json['user']['csrf_token'] ?? '';
        if (is_string($token) && $token !== '') {
            $this->csrfToken = $token;
        }
        return $response;
    }

    /** Zet het CSRF-token handmatig (bijv. na een handmatig doorlopen MFA-login). */
    public function setCsrfToken(string $token): void {
        $this->csrfToken = $token;
    }

    /** @return array{status:int, httpCode:int, json:array, raw:string} */
    public function request(string $method, string $path, ?array $body = null, ?bool $withCsrf = true, ?string $rawBody = null): array {
        $ch = curl_init($this->baseUrl . $path);
        $headers = ['Accept: application/json'];

        $options = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_COOKIEFILE => $this->cookieJar,
            CURLOPT_COOKIEJAR => $this->cookieJar,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_HTTPHEADER => $headers,
        ];

        if ($body !== null) {
            $options[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $headers[] = 'Content-Type: application/json';
        } elseif ($rawBody !== null) {
            // Rauwe body (bijv. ongeldige JSON om bewust een app_log-regel te genereren).
            $options[CURLOPT_POSTFIELDS] = $rawBody;
            $headers[] = 'Content-Type: application/json';
        }

        $sendCsrf = $withCsrf && $this->csrfToken !== '' && !in_array($method, ['GET', 'HEAD', 'OPTIONS'], true);
        if ($sendCsrf) {
            $headers[] = 'X-CSRF-Token: ' . $this->csrfToken;
        }

        $options[CURLOPT_HTTPHEADER] = $headers;
        curl_setopt_array($ch, $options);

        $raw = curl_exec($ch);
        if ($raw === false) {
            throw new RuntimeException('cURL-fout: ' . curl_error($ch));
        }
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $contentType = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        curl_close($ch);

        $decoded = json_decode($raw, true);
        return [
            'status' => $status,
            'httpCode' => $status,
            'json' => is_array($decoded) ? $decoded : [],
            'raw' => $raw,
            'content_type' => $contentType,
        ];
    }

    /** Multipart-upload (bijv. Modellenbank). $fields bevat CURLFile-waarden voor bestanden. */
    public function upload(string $path, array $fields): array {
        $ch = curl_init($this->baseUrl . $path);
        $headers = ['Accept: application/json'];
        if ($this->csrfToken !== '') {
            $headers[] = 'X-CSRF-Token: ' . $this->csrfToken;
        }
        $options = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_COOKIEFILE => $this->cookieJar,
            CURLOPT_COOKIEJAR => $this->cookieJar,
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $fields,
            CURLOPT_TIMEOUT => 60,
            CURLOPT_HTTPHEADER => $headers,
        ];
        curl_setopt_array($ch, $options);

        $raw = curl_exec($ch);
        if ($raw === false) {
            throw new RuntimeException('cURL-fout: ' . curl_error($ch));
        }
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $contentType = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        curl_close($ch);

        $decoded = json_decode($raw, true);
        return [
            'status' => $status,
            'httpCode' => $status,
            'json' => is_array($decoded) ? $decoded : [],
            'raw' => $raw,
            'content_type' => $contentType,
        ];
    }
}

// ---------------------------------------------------------------- Runner

final class TestRunner {
    private int $passed = 0;
    private int $failed = 0;
    private array $failures = [];
    private string $section = '';

    public function section(string $name): void {
        $this->section = $name;
        echo "\n== $name ==\n";
    }

    public function ok(string $name, bool $condition, string|bool $detail = ''): void {
        if (is_bool($detail)) {
            $detail = 'verwacht ' . var_export($detail, true);
        }
        if ($condition) {
            $this->passed++;
            echo "  [OK]   $name\n";
            return;
        }
        $this->failed++;
        $this->failures[] = "[$this->section] $name" . ($detail !== '' ? " — $detail" : '');
        echo "  [FAIL] $name" . ($detail !== '' ? " — $detail" : '') . "\n";
    }

    public function status(array $response, string $name, int $expected): void {
        $this->ok($name . " (HTTP $expected)", $response['status'] === $expected, 'kreeg HTTP ' . $response['status']);
    }

    public function eq(string $name, mixed $actual, mixed $expected): void {
        $this->ok($name, $actual === $expected, 'kreeg ' . var_export($actual, true) . ', verwacht ' . var_export($expected, true));
    }

    public function matches(string $name, string $haystack, string $pattern): void {
        $this->ok($name, preg_match($pattern, $haystack) === 1, 'kreeg "' . $haystack . '"');
    }

    public function summary(): int {
        echo "\n" . str_repeat('=', 50) . "\n";
        echo "Resultaat: {$this->passed} geslaagd, {$this->failed} gefaald\n";
        if ($this->failures !== []) {
            echo "\nGefaalde tests:\n";
            foreach ($this->failures as $failure) {
                echo "  - $failure\n";
            }
        }
        return $this->failed > 0 ? 1 : 0;
    }
}

// ---------------------------------------------------------------- tests

function fetchUserIdByName(ApiClient $client, string $name): int {
    $r = $client->request('GET', '/api/users.php');
    if (($r['json']['ok'] ?? null) !== true) return 0;
    foreach (($r['json']['data'] ?? []) as $u) {
        if (($u['name'] ?? '') === $name) return (int)$u['id'];
    }
    return 0;
}

/**
 * Leg één identificatieregistratie vast voor een dossier.
 *
 * Sinds migratie 052 is identiteit een harde voorwaarde voor goedkeuring
 * (Wwft art. 10-13): zonder deze regel weigert de server `goedgekeurd`.
 */
function saveIdentityVerification(
    ApiClient $client,
    int $wwftId,
    array $overrides = [],
): array {
    $person = array_merge([
        'role' => 'CLIENT',
        'fullName' => 'Jansen, A.',
        'documentType' => 'PASSPORT',
        'documentNumber' => 'NXT' . str_pad((string)($wwftId % 100000), 6, '0', STR_PAD_LEFT),
        'documentIssueDate' => '2024-01-15',
        'documentIssuePlace' => 'Amsterdam',
        'documentValidUntil' => '2034-01-15',
        'identifiedAt' => '2026-01-15',
        'verificationMethod' => 'DOCUMENT',
    ], $overrides);

    return $client->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $wwftId,
        'persons' => [$person],
    ]);
}

/**
 * Controleer vóór de tests dat de server een testomgeving draait (test-DB).
 * Zonder KANTOOR_ENV_FILE leest api/config.php de project-.env en verbindt de
 * server met de LIVE database; inloggen met het testwachtwoord faalt dan.
 * Return: null = ok, anders een foutmelding.
 */
function preflightTestEnv(string $baseUrl): ?string {
    $adminName = getenv('TEST_ADMIN_NAME') ?: 'admin';
    $adminPass = getenv('TEST_ADMIN_PASS') ?: 'AdminTest1234!';

    $client = new ApiClient($baseUrl);
    $r = $client->request('POST', '/api/login.php', ['name' => $adminName, 'password' => $adminPass], false);

    if (($r['json']['ok'] ?? null) === true) {
        // Beheerder doorloopt de MFA-stap; ook die moet hier werken.
        if (($r['json']['mfaRequired'] ?? null) === true) {
            $secret = is_string($r['json']['secret'] ?? null) ? $r['json']['secret'] : TEST_TOTP_SECRET;
            $r = $client->request('POST', '/api/login.php', [
                'action' => 'mfa',
                'mfaToken' => (string)($r['json']['mfaToken'] ?? ''),
                'code' => totpCurrentCode($secret),
            ], false);
            if (($r['json']['ok'] ?? null) === true) {
                return null;
            }
            return 'Preflight mislukt: de MFA-stap faalt (' . (string)($r['json']['error'] ?? 'onbekend') . ").\n"
                . "Mogelijke oorzaken:\n"
                . '  1. CREDENTIALS_KEY ontbreekt in de test-.env (MFA is dan uitgeschakeld)\n'
                . '  2. het testgeheim in de DB verschilt van TEST_TOTP_SECRET -> draai scripts/api-integration-setup.php opnieuw';
        }
        return null;
    }

    $error = (string)($r['json']['error'] ?? ('HTTP ' . $r['status']));
    if (str_contains($error, 'Ongeldige combinatie')) {
        return 'Preflight mislukt: inloggen als "' . $adminName . '" met het testwachtwoord werkt niet (' . $error . ").\n"
            . 'Mogelijke oorzaken:'
            . "\n  1. testdatabase niet opgezet -> draai scripts/api-integration-setup.php"
            . "\n  2. server draait tegen de LIVE database -> herstart de server met KANTOOR_ENV_FILE"
            . ' naar de testomgeving (bijv. KANTOOR_ENV_FILE=<pad>/kantoor-test.env php -S 127.0.0.1:8080)';
    }
    if (str_contains($error, 'Databasefout')) {
        return 'Preflight mislukt: de server kan de testdatabase niet bereiken (' . $error . ').';
    }
    return 'Preflight mislukt: ' . $error;
}

function runTests(string $baseUrl): int {
    $t = new TestRunner();
    $stamp = date('YmdHis') . random_int(100, 999);

    $preflight = preflightTestEnv($baseUrl);
    if ($preflight !== null) {
        echo $preflight . "\n";
        return 1;
    }

    $admin = new ApiClient($baseUrl);
    $worker = new ApiClient($baseUrl);
    $anon = new ApiClient($baseUrl);

    // ---------- Auth & beveiliging ----------
    $t->section('Auth & beveiliging');

    $r = $anon->request('GET', '/api/app-config.php');
    $t->status($r, 'app-config is publiek', 200);
    $t->ok('app-config ok:true', ($r['json']['ok'] ?? null) === true);
    $t->ok('app-config heeft statuses', in_array('In voorbereiding', $r['json']['data']['statuses'] ?? [], true));
    $t->ok('app-config heeft planningTypes', count($r['json']['data']['planningTypes'] ?? []) >= 1);
    $t->matches('app-config versie-formaat', (string)($r['json']['data']['version'] ?? ''), '/^\d+\.\d+\.\d+$/');

    $r = $anon->request('GET', '/api/me.php');
    $t->ok('me zonder sessie -> niet ingelogd', ($r['json']['ok'] ?? null) === false);

    $r = $anon->request('GET', '/api/users.php');
    $t->status($r, 'users zonder sessie -> 401', 401);

    $r = $anon->request('POST', '/api/login.php', ['name' => 'admin', 'password' => 'fout-wachtwoord'], false);
    $t->status($r, 'login met fout wachtwoord', 401);
    $t->ok('login fout -> ok:false', ($r['json']['ok'] ?? null) === false);
    $t->matches('login fout melding', (string)($r['json']['error'] ?? ''), '/Ongeldige combinatie/');

    $r = $admin->login('admin', 'AdminTest1234!');
    $t->status($r, 'login admin', 200);
    $t->ok('login admin ok', ($r['json']['ok'] ?? null) === true);
    $t->eq('login admin rol', $r['json']['user']['role'] ?? null, 'beheerder');
    $t->ok('login geeft csrf_token', ($r['json']['user']['csrf_token'] ?? '') !== '');

    $r = $admin->request('GET', '/api/me.php');
    $t->ok('me na login', ($r['json']['ok'] ?? null) === true && ($r['json']['user']['name'] ?? '') === 'admin');

    $r = $admin->request('POST', '/api/tasks.php', ['title' => 'x', 'status' => 'In voorbereiding', 'deadline' => '2030-01-01'], false);
    $t->status($r, 'muterend zonder CSRF -> 403', 403);
    $t->matches('CSRF-foutmelding', (string)($r['json']['error'] ?? ''), '/Ongeldig CSRF-token/');

    // ---------- Clienten ----------
    $t->section('Clienten');

    $clientName = "Integratietest Klant $stamp";
    $clientNumber = 'IT-' . $stamp;

    $r = $anon->request('GET', '/api/check-client-number.php?client_number=' . urlencode($clientNumber));
    $t->ok('clientnummer bestaat nog niet', ($r['json']['data']['exists'] ?? true) === false);

    $r = $admin->request('POST', '/api/clients.php', [
        'name' => $clientName,
        'client_number' => $clientNumber,
        'birthdate' => '1990-05-01',
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'client aanmaken', 200);
    $t->ok('client aanmaken ok', ($r['json']['ok'] ?? null) === true);
    $clientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('client id > 0', $clientId > 0);

    $r = $admin->request('POST', '/api/clients.php', ['name' => $clientName . ' 2', 'client_number' => $clientNumber]);
    $t->ok('duplicaat clientnummer -> error', ($r['json']['ok'] ?? null) === false);
    $t->matches('duplicaat melding', (string)($r['json']['error'] ?? ''), '/Klantnummer bestaat al/');

    $r = $admin->request('POST', '/api/clients.php', ['name' => $clientName]);
    $t->ok('vergelijkbare klant -> similar_clients', isset($r['json']['data']['similar_clients']));

    $r = $admin->request('POST', '/api/clients.php', ['name' => $clientName, 'force' => true]);
    $t->ok('client met force aanmaken', ($r['json']['ok'] ?? null) === true);

    // Zoek op het unieke klantnummer, niet op de naam: de zoekendpoint
    // begrenst op 50 resultaten gesorteerd op naam, waardoor opeenvolgende
    // testruns met een vergelijkbare naam de verse klant eruit duwden.
    $r = $admin->request('GET', '/api/clients.php?search=' . urlencode($clientNumber));
    $t->status($r, 'clients zoeken', 200);
    $found = array_filter($r['json']['data'] ?? [], static fn($c) => ($c['client_number'] ?? null) === $clientNumber);
    $t->ok('client in zoekresultaten', count($found) >= 1);

    $r = $admin->request('PUT', '/api/clients.php?id=' . $clientId, ['name' => $clientName . ' Gewijzigd', 'client_number' => $clientNumber]);
    $t->ok('client bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/check-client-number.php?client_number=' . urlencode($clientNumber));
    $t->ok('clientnummer bestaat nu', ($r['json']['data']['exists'] ?? false) === true);

    // ---------- Taken + opmerkingen ----------
    $t->section('Taken & opmerkingen');

    $deadline = date('Y-m-d', strtotime('+30 days'));
    $taskTitle = "Integratietaak $stamp";

    $r = $admin->request('POST', '/api/tasks.php', [
        'title' => $taskTitle,
        'status' => 'In voorbereiding',
        'deadline' => $deadline,
        'notes' => 'testnoot',
    ]);
    $t->status($r, 'taak aanmaken', 200);
    $taskId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('taak id > 0', $taskId > 0);
    $t->eq('taak status', $r['json']['data']['status'] ?? null, 'In voorbereiding');

    $r = $admin->request('POST', '/api/tasks.php', ['title' => 'x', 'status' => 'Bogus', 'deadline' => $deadline]);
    $t->ok('ongeldige status -> error', ($r['json']['ok'] ?? null) === false);
    $t->matches('status-validatie', (string)($r['json']['error'] ?? ''), '/Status moet een van/');

    $r = $admin->request('GET', '/api/tasks.php?page=1&limit=5');
    $t->ok('taken-lijst ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('taken total >= 1', ($r['json']['total'] ?? 0) >= 1);
    $t->ok('taak in lijst', in_array($taskId, array_column($r['json']['data'] ?? [], 'id'), true));

    $r = $admin->request('PUT', '/api/tasks.php?id=' . $taskId, ['status' => 'Afgerond']);
    $t->ok('taak bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('DELETE', '/api/tasks.php?id=' . $taskId);
    $t->ok('taak verwijderen', ($r['json']['ok'] ?? null) === true);

    // ---------- Planning ----------
    $t->section('Planning');

    $year = (int)date('Y') + 1;

    $r = $admin->request('POST', '/api/clients.php', ['name' => "Planning Klant $stamp", 'legal_form' => 'eenmanszaak', 'force' => true]);
    $t->ok('planning-klant aanmaken', ($r['json']['ok'] ?? null) === true);
    $planningClientId = (int)($r['json']['data']['id'] ?? 0);

    $r = $admin->request('POST', '/api/planning.php', [
        'client_id' => $planningClientId,
        'year' => $year,
        'type' => 'ib',
        'deadline' => "$year-05-01",
        'status' => 'open',
    ]);
    $t->ok('planningitem aanmaken', ($r['json']['ok'] ?? null) === true);
    $planningId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('planning id > 0', $planningId > 0);

    $r = $admin->request('POST', '/api/planning.php', [
        'client_id' => $planningClientId,
        'year' => $year,
        'type' => 'ib',
        'deadline' => "$year-05-01",
        'status' => 'open',
    ]);
    $t->ok('duplicaat planningitem -> error', ($r['json']['ok'] ?? null) === false);
    $t->matches('duplicaat planning melding', (string)($r['json']['error'] ?? ''), '/bestaat al een planningitem/');

    $r = $admin->request('GET', "/api/planning.php?action=list&year=$year");
    $t->ok('planning-lijst ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('planningitem in lijst', in_array($planningId, array_column($r['json']['data'] ?? [], 'id'), true));

    $r = $admin->request('PUT', "/api/planning.php?id=$planningId", ['status' => 'gereed']);
    $t->ok('planningitem bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('POST', '/api/clients.php', ['name' => "Batch Klant $stamp", 'legal_form' => 'eenmanszaak', 'force' => true]);
    $t->ok('batch-klant aanmaken', ($r['json']['ok'] ?? null) === true);
    $batchClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('batch-klant id > 0', $batchClientId > 0);

    $r = $admin->request('POST', '/api/planning.php', ['action' => 'batch_preview', 'year' => $year, 'types' => ['ib']]);
    $t->ok('batch preview ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('batch preview created >= 1', ($r['json']['data']['created'] ?? 0) >= 1);

    $r = $admin->request('POST', '/api/planning.php', ['action' => 'batch_create', 'year' => $year, 'types' => ['ib']]);
    $t->ok('batch create ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('batch create levert ids', is_array($r['json']['data']['ids'] ?? null));

    $r = $admin->request('DELETE', "/api/planning.php?id=$planningId");
    $t->ok('planningitem verwijderen', ($r['json']['ok'] ?? null) === true);

    if ($batchClientId > 0) {
        $r = $admin->request('DELETE', '/api/clients.php?id=' . $batchClientId);
        $t->ok('batch-klant opruimen', ($r['json']['ok'] ?? null) === true);
    }

    // ---------- Gebruikersbeheer ----------
    $t->section('Gebruikersbeheer');

    $workerName = 'testmedewerker' . $stamp;
    $workerPassword = 'Wachtwoord123!';

    $r = $admin->request('POST', '/api/users.php', [
        'name' => $workerName,
        'password' => $workerPassword,
        'role' => 'medewerker',
        'extension' => '1234',
    ]);
    $t->ok('medewerker aanmaken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/users.php');
    $t->ok('users-lijst ok', ($r['json']['ok'] ?? null) === true);
    $foundUsers = array_filter($r['json']['data'] ?? [], static fn($u) => ($u['name'] ?? '') === $workerName);
    $t->ok('medewerker in lijst', count($foundUsers) >= 1);
    $workerUserId = (int)(current($foundUsers)['id'] ?? 0);
    $t->ok('medewerker id > 0', $workerUserId > 0);

    $r = $admin->request('POST', '/api/users.php', ['name' => 'te-kort', 'password' => 'kort1', 'role' => 'medewerker']);
    $t->ok('zwak wachtwoord -> error', ($r['json']['ok'] ?? null) === false);

    $r = $worker->login($workerName, $workerPassword);
    $t->ok('medewerker kan inloggen', ($r['json']['ok'] ?? null) === true);

    $r = $worker->request('POST', '/api/users.php', ['name' => 'mag-niet', 'password' => 'Wachtwoord456!', 'role' => 'medewerker']);
    $t->status($r, 'medewerker mag geen gebruiker aanmaken -> 403', 403);

    $r = $admin->request('PUT', '/api/users.php?id=' . $workerUserId, ['name' => $workerName, 'role' => 'beheerder']);
    $t->ok('rol bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('DELETE', '/api/users.php?id=' . $workerUserId);
    $t->ok('medewerker verwijderen', ($r['json']['ok'] ?? null) === true);

    // ---------- Herkoppeling (reassign) ----------
    $t->section('Herkoppeling');

    $userA = 'reassignA' . $stamp;
    $userB = 'reassignB' . $stamp;
    $r = $admin->request('POST', '/api/users.php', ['name' => $userA, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('gebruiker A aanmaken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('POST', '/api/users.php', ['name' => $userB, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('gebruiker B aanmaken', ($r['json']['ok'] ?? null) === true);

    $idA = fetchUserIdByName($admin, $userA);
    $idB = fetchUserIdByName($admin, $userB);
    $t->ok('twee testgebruikers aangemaakt', $idA > 0 && $idB > 0);

    if ($idA > 0 && $idB > 0) {
        $r = $admin->request('POST', '/api/tasks.php', ['title' => "Reassigntaak $stamp", 'status' => 'Uitvoeren', 'deadline' => $deadline, 'user_id' => $idA]);
        $t->ok('taak met toewijzing aanmaken', ($r['json']['ok'] ?? null) === true);
        $reassignTaskId = (int)($r['json']['data']['id'] ?? 0);

        $r = $admin->request('POST', '/api/reassign.php', ['from_user_id' => $idA, 'to_user_id' => $idB]);
        $t->ok('herkoppeling ok', ($r['json']['ok'] ?? null) === true);
        $t->ok('herkoppeling heeft minstens 1 item verplaatst', ($r['json']['data']['bijgewerkt'] ?? 0) >= 1);

        $r = $admin->request('DELETE', '/api/tasks.php?id=' . $reassignTaskId);
        $t->ok('reassigntaak opruimen', ($r['json']['ok'] ?? null) === true);
        $r = $admin->request('DELETE', '/api/users.php?id=' . $idA);
        $r = $admin->request('DELETE', '/api/users.php?id=' . $idB);
    }

    // ---------- Credentials (versleuteld) ----------
    $t->section('Credentials');

    $credentialName = 'Integratietest Site ' . $stamp;
    $r = $admin->request('POST', '/api/credentials.php', [
        'site_name' => $credentialName,
        'username' => 'gebruiker1',
        'password' => 'Geheim123!',
        'category' => 'overig',
        'url' => 'https://example.com',
        'notes' => 'test',
    ]);
    $t->ok('credential aanmaken', ($r['json']['ok'] ?? null) === true);
    $credentialId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('credential id > 0', $credentialId > 0);

    $r = $admin->request('GET', '/api/credentials.php?action=password&id=' . $credentialId);
    $t->eq('credential wachtwoord round-trip', $r['json']['data']['password'] ?? null, 'Geheim123!');

    $r = $admin->request('GET', '/api/credentials.php?search=' . urlencode('Integratietest Site'));
    $t->ok('credentials zoeken', ($r['json']['data']['total'] ?? 0) >= 1);
    $created = null;
    foreach (($r['json']['data']['data'] ?? []) as $c) {
        if (($c['id'] ?? 0) === $credentialId) { $created = $c; break; }
    }
    $t->ok('credential heeft rotatieveld', is_array($created['rotation'] ?? null));
    $t->ok('verse credential heeft password_changed_at', is_string($created['password_changed_at'] ?? null) && $created['password_changed_at'] !== '');
    $t->ok('verse credential is niet vervallen', ($created['rotation']['rotation_due'] ?? true) === false);
    $t->ok('wachtwoordleeftijd is een getal', is_numeric($created['rotation']['password_age_days'] ?? null));

    $r = $admin->request('PUT', '/api/credentials.php?id=' . $credentialId, [
        'site_name' => $credentialName,
        'username' => 'gebruiker2',
        'password' => 'NieuwGeheim456!',
    ]);
    $t->ok('credential bijwerken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/credentials.php?action=password&id=' . $credentialId);
    $t->eq('credential nieuw wachtwoord', $r['json']['data']['password'] ?? null, 'NieuwGeheim456!');

    $r = $admin->request('GET', '/api/credentials.php?search=' . urlencode('Integratietest Site'));
    $updated = null;
    foreach (($r['json']['data']['data'] ?? []) as $c) {
        if (($c['id'] ?? 0) === $credentialId) { $updated = $c; break; }
    }
    $t->ok('na wachtwoordwijziging nog niet vervallen', ($updated['rotation']['rotation_due'] ?? true) === false);

    $r = $admin->request('DELETE', '/api/credentials.php?id=' . $credentialId);
    $t->ok('credential verwijderen', ($r['json']['ok'] ?? null) === true);

    // ---------- MFA (2FA/TOTP) ----------
    $t->section('MFA (2FA/TOTP)');

    $r = $anon->request('GET', '/api/mfa.php');
    $t->status($r, 'mfa zonder sessie -> 401', 401);
    $r = $worker->request('GET', '/api/mfa.php');
    $t->status($r, 'mfa als medewerker -> 403', 403);

    $r = $admin->request('GET', '/api/mfa.php');
    $t->ok('mfa-status beheerder ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('testbeheerder heeft 2FA aan', ($r['json']['data']['enabled'] ?? null) === true);

    // Nieuwe beheerder: eerste login toont de enroll-stap (server genereert geheim).
    $mfaAdminName = 'mfaadmin' . $stamp;
    $mfaAdminPass = 'MfaAdmin123!';
    $r = $admin->request('POST', '/api/users.php', ['name' => $mfaAdminName, 'password' => $mfaAdminPass, 'role' => 'beheerder']);
    $t->ok('mfa-beheerder aanmaken', ($r['json']['ok'] ?? null) === true);
    $mfaAdminId = fetchUserIdByName($admin, $mfaAdminName);

    $mfaAdmin = new ApiClient($baseUrl);
    $r = $mfaAdmin->request('POST', '/api/login.php', ['name' => $mfaAdminName, 'password' => $mfaAdminPass], false);
    $t->ok('login zonder 2FA -> mfaRequired', ($r['json']['mfaRequired'] ?? null) === true);
    $t->ok('enroll verplicht', ($r['json']['enrollRequired'] ?? null) === true);
    $enrollSecret = (string)($r['json']['secret'] ?? '');
    $t->ok('enroll geeft geheim', $enrollSecret !== '');
    $t->matches('enroll geeft otpauthUri', (string)($r['json']['otpauthUri'] ?? ''), '/^otpauth:\/\/totp\//');

    $mfaToken = (string)$r['json']['mfaToken'];
    $r = $mfaAdmin->request('POST', '/api/login.php', ['action' => 'mfa', 'mfaToken' => $mfaToken, 'code' => '000000'], false);
    $t->ok('verkeerde 2FA-code -> fout', ($r['json']['ok'] ?? null) === false);

    $r = $mfaAdmin->request('POST', '/api/login.php', ['action' => 'mfa', 'mfaToken' => $mfaToken, 'code' => totpCurrentCode($enrollSecret)], false);
    $t->ok('geldige 2FA-code -> ingelogd', ($r['json']['ok'] ?? null) === true);
    $t->ok('mfa-login geeft csrf_token', ($r['json']['user']['csrf_token'] ?? '') !== '');
    $mfaAdmin->setCsrfToken((string)($r['json']['user']['csrf_token'] ?? ''));

    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('mfa-status na enroll aan', ($r['json']['data']['enabled'] ?? null) === true);

    // Tweede login: nu ingeschreven, geen geheim meer in de response.
    $r = $mfaAdmin->login($mfaAdminName, $mfaAdminPass, $enrollSecret);
    $t->ok('tweede login met MFA -> ingelogd', ($r['json']['ok'] ?? null) === true);

    // Uitschakelen via Instellingen: verkeerde code faalt, goede code slaagt.
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'disable', 'code' => '000000']);
    $t->ok('disable met verkeerde code -> fout', ($r['json']['ok'] ?? null) === false);
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'disable', 'code' => totpCurrentCode($enrollSecret)]);
    $t->ok('disable met geldige code', ($r['json']['ok'] ?? null) === true);
    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('mfa na disable uit', ($r['json']['data']['enabled'] ?? null) === false);

    // Inschakelen vereist eerst een nieuw geheim.
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'enable', 'code' => totpCurrentCode($enrollSecret)]);
    $t->ok('enable zonder generate -> fout', ($r['json']['ok'] ?? null) === false);

    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'generate']);
    $genSecret = (string)($r['json']['data']['secret'] ?? '');
    $t->ok('generate geeft geheim', $genSecret !== '');
    $t->matches('generate geeft otpauthUri', (string)($r['json']['data']['otpauthUri'] ?? ''), '/^otpauth:\/\/totp\//');
    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('na generate nog niet actief', ($r['json']['data']['enabled'] ?? null) === false);

    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'enable', 'code' => '000000']);
    $t->ok('enable met verkeerde code -> fout', ($r['json']['ok'] ?? null) === false);
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'enable', 'code' => totpCurrentCode($genSecret)]);
    $t->ok('enable met geldige code', ($r['json']['ok'] ?? null) === true);
    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('mfa na enable weer aan', ($r['json']['data']['enabled'] ?? null) === true);

    if ($mfaAdminId > 0) {
        $r = $admin->request('DELETE', '/api/users.php?id=' . $mfaAdminId);
        $t->ok('mfa-beheerder opruimen', ($r['json']['ok'] ?? null) === true);
    }

    // ---------- Audit & overig ----------
    $t->section('Audit & overig');

    $r = $admin->request('GET', '/api/audit.php?limit=20');
    $t->ok('audit-lijst ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('audit heeft entries', ($r['json']['total'] ?? 0) >= 1);

    $r = $admin->request('GET', '/api/folder-templates.php');
    $t->ok('folder-templates ophalen', ($r['json']['ok'] ?? null) === true);

    // ---------- Status (healthcheck) ----------
    $t->section('Status (healthcheck)');

    $r = $anon->request('GET', '/api/health.php');
    $t->status($r, 'health zonder sessie -> 401', 401);

    $healthWorkerName = 'healthworker' . $stamp;
    $r = $admin->request('POST', '/api/users.php', ['name' => $healthWorkerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('health-medewerker aanmaken', ($r['json']['ok'] ?? null) === true);

    $healthWorker = new ApiClient($baseUrl);
    $r = $healthWorker->login($healthWorkerName, 'Wachtwoord123!');
    $t->ok('health-medewerker kan inloggen', ($r['json']['ok'] ?? null) === true);

    $r = $healthWorker->request('GET', '/api/health.php');
    $t->status($r, 'health als medewerker -> 403', 403);

    $r = $admin->request('GET', '/api/health.php');
    $t->status($r, 'health als beheerder -> 200', 200);
    $t->ok('health ok:true', ($r['json']['ok'] ?? null) === true);
    $t->matches('health versie-formaat', (string)($r['json']['data']['version'] ?? ''), '/^\d+\.\d+\.\d+$/');
    $t->ok('health db.ok', ($r['json']['data']['db']['ok'] ?? null) === true);
    $t->ok('health db up-to-date', ($r['json']['data']['db']['up_to_date'] ?? null) === true);
    $t->ok('health db schema-version >= 24', ($r['json']['data']['db']['schema_version'] ?? 0) >= 24);
    $t->ok('health credentials-key ingesteld', ($r['json']['data']['credential_key_set'] ?? null) === true);
    $t->ok('health errors-telling is getal', is_int($r['json']['data']['errors']['last_24h'] ?? null));
    $t->ok('health recente fouten is array', is_array($r['json']['data']['errors']['recent'] ?? null));
    $t->ok('health actieve sessies >= 1', ($r['json']['data']['active_sessions'] ?? 0) >= 1);
    $t->ok('health laatste activiteit gevuld', ($r['json']['data']['last_activity'] ?? '') !== null && $r['json']['data']['last_activity'] !== null);
    $t->ok('health bevat usage-overzicht', is_array($r['json']['data']['usage'] ?? null));
    $t->ok('health request-totaal >= 1', ($r['json']['data']['requests']['total'] ?? 0) >= 1);
    $t->ok('health request-avg is getal', is_int($r['json']['data']['requests']['avg_duration_ms'] ?? null));
    $t->ok('health request-by_endpoint is array', is_array($r['json']['data']['requests']['by_endpoint'] ?? null));
    $t->ok('health request-slowest is array', is_array($r['json']['data']['requests']['slowest'] ?? null));
    $t->ok('health alerts is array', is_array($r['json']['data']['alerts'] ?? null));
    foreach ($r['json']['data']['alerts'] ?? [] as $alert) {
        $t->ok('health alert heeft severity', in_array($alert['severity'] ?? '', ['warning', 'critical'], true));
        $t->ok('health alert heeft code/title/detail',
            ($alert['code'] ?? '') !== '' && ($alert['title'] ?? '') !== '' && ($alert['detail'] ?? '') !== '');
    }

    $bk = $r['json']['data']['backup'] ?? null;
    $t->ok('health backup is array', is_array($bk));
    $t->ok('health backup.exists is bool', is_bool($bk['exists'] ?? null));
    $t->ok('health backup.latest is string|null', is_string($bk['latest'] ?? null) || ($bk['latest'] ?? null) === null);
    $t->ok('health backup.latest_age_hours is getal|null', is_int($bk['latest_age_hours'] ?? null) || is_float($bk['latest_age_hours'] ?? null) || ($bk['latest_age_hours'] ?? null) === null);
    $t->ok('health backup.restore is array', is_array($bk['restore'] ?? null));
    $t->ok('health backup.restore.ran is bool', is_bool($bk['restore']['ran'] ?? null));
    $t->ok('health backup.last_failed is bool', is_bool($bk['last_failed'] ?? null));
    // CI: de setup plaatst een dummy-back-up; de healthcheck moet die zien.
    $t->ok('health backup CI-dummy aanwezig', ($bk['exists'] ?? null) === true);
    $t->ok('health backup CI-bestand herkend', ($bk['latest'] ?? '') === 'kantoor_dashboard_2026-01-01_000000.sql.zip');
    $t->ok('health geen no_backup-alert in CI', !in_array('no_backup', array_column($r['json']['data']['alerts'] ?? [], 'code'), true));
    $t->ok('health https is bool', is_bool($r['json']['data']['https'] ?? null));
    $t->ok('health loopback is bool', is_bool($r['json']['data']['loopback'] ?? null));
    $t->ok('health proxy_headers is bool', is_bool($r['json']['data']['proxy_headers'] ?? null));
    $t->ok('health proxy_trusted is bool', is_bool($r['json']['data']['proxy_trusted'] ?? null));
    $t->ok('health geen https_disabled-alert op loopback-CI', !in_array('https_disabled', array_column($r['json']['data']['alerts'] ?? [], 'code'), true));
    $t->ok('health notify is array', is_array($r['json']['data']['notify'] ?? null));
    $t->ok('health notify.webhook is bool', is_bool($r['json']['data']['notify']['webhook'] ?? null));
    $t->ok('health notify.email is bool', is_bool($r['json']['data']['notify']['email'] ?? null));
    $t->ok('health notify.notify_recovery is bool', is_bool($r['json']['data']['notify']['notify_recovery'] ?? null));
    $t->ok('health notify.mail_delivery is mail|smtp', in_array($r['json']['data']['notify']['mail_delivery'] ?? null, ['mail', 'smtp'], true));

    // ---------- Alert-testmelding ----------
    $t->section('Alert-testmelding');
    $r = $anon->request('POST', '/api/health-alert-test.php');
    $t->status($r, 'alert-test anon -> 403 (CSRF eerst)', 403);
    $r = $healthWorker->request('POST', '/api/health-alert-test.php');
    $t->status($r, 'alert-test als medewerker -> 403', 403);
    $r = $admin->request('POST', '/api/health-alert-test.php');
    $t->ok('alert-test zonder kanalen -> nette fout', ($r['json']['ok'] ?? null) === false);
    $t->ok('alert-test noemt configuratie', str_contains((string)($r['json']['error'] ?? ''), 'ALERT_WEBHOOK_URL'));

    // ---------- Usage metrics ----------
    $t->section('Usage metrics');

    $r = $anon->request('POST', '/api/usage.php', ['mode' => 'dashboard']);
    $t->status($r, 'usage anon -> 403 (CSRF eerst)', 403);

    $r = $healthWorker->request('POST', '/api/usage.php', ['mode' => 'dashboard']);
    $t->ok('usage als medewerker loggen', ($r['json']['ok'] ?? null) === true);

    $r = $healthWorker->request('POST', '/api/usage.php', ['mode' => 'dossiers', 'view_id' => 'calendar']);
    $t->ok('usage met view_id loggen', ($r['json']['ok'] ?? null) === true);

    $r = $healthWorker->request('POST', '/api/usage.php', ['mode' => 'onbekend']);
    $t->ok('usage ongeldige module afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $healthWorker->request('GET', '/api/usage.php?days=7');
    $t->status($r, 'usage-overzicht als medewerker -> 403', 403);

    $r = $admin->request('GET', '/api/usage.php?days=7');
    $t->status($r, 'usage-overzicht als beheerder -> 200', 200);
    $t->ok('usage ok:true', ($r['json']['ok'] ?? null) === true);
    $t->ok('usage totaal >= 2', ($r['json']['data']['total'] ?? 0) >= 2);
    $t->ok('usage by_mode is array', is_array($r['json']['data']['by_mode'] ?? null));
    $t->ok('usage by_user is array', is_array($r['json']['data']['by_user'] ?? null));

    $healthWorkerId = fetchUserIdByName($admin, $healthWorkerName);
    if ($healthWorkerId > 0) {
        $r = $admin->request('DELETE', '/api/users.php?id=' . $healthWorkerId);
        $t->ok('health-medewerker opruimen', ($r['json']['ok'] ?? null) === true);
    }

    // ---------- Fouten markeren (app_log) ----------
    $t->section('Fouten markeren');

    // Deterministic nieuwe app_log-regel maken: een ongeldige JSON-body wordt
    // door apiRequest.php afgewezen én vastgelegd via logAppError().
    $r = $admin->request('GET', '/api/health.php');
    $beforeIds = array_map(static fn(array $e): int => (int)($e['id'] ?? 0), $r['json']['data']['errors']['recent'] ?? []);

    $r = $anon->request('POST', '/api/health.php', null, false, 'ongeldige json');
    $t->status($r, 'ongeldige JSON -> 400', 400);
    $t->ok('ongeldige JSON gemeld', str_contains($r['raw'], 'ongeldige JSON'));

    $r = $admin->request('GET', '/api/health.php');
    $newOnes = array_values(array_filter($r['json']['data']['errors']['recent'] ?? [], static fn(array $e): bool => !in_array((int)($e['id'] ?? 0), $beforeIds, true)));
    $t->ok('ongeldige JSON als fout gelogd', count($newOnes) >= 1);
    $errId = (int)($newOnes[0]['id'] ?? 0);
    $t->ok('nieuwe fout begint als open', ($newOnes[0]['resolved_at'] ?? null) === null);

    $r = $healthWorker->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'resolve']);
    $t->status($r, 'resolve als medewerker -> 403', 403);

    $r = $anon->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'resolve'], false);
    $t->status($r, 'resolve zonder sessie -> 403 (CSRF eerst)', 403);

    $r = $admin->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'resolve']);
    $t->ok('resolve als beheerder -> ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('resolve geeft resolved:true', ($r['json']['data']['resolved'] ?? null) === true);
    $t->ok('resolve geeft resolved_at', is_string($r['json']['data']['resolved_at'] ?? null));

    $r = $admin->request('GET', '/api/health.php');
    $row = null;
    foreach ($r['json']['data']['errors']['recent'] ?? [] as $e) {
        if ((int)($e['id'] ?? 0) === $errId) $row = $e;
    }
    $t->ok('opgeloste fout nog zichtbaar in recent (met resolved_at)', is_array($row) && ($row['resolved_at'] ?? null) !== null);

    $r = $admin->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'reopen']);
    $t->ok('reopen als beheerder -> ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('reopen geeft resolved:false', ($r['json']['data']['resolved'] ?? null) === false);

    $r = $admin->request('POST', '/api/errors.php', ['id' => 999999999, 'action' => 'resolve']);
    $t->ok('resolve onbekend id afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'boom']);
    $t->ok('ongeldige actie afgewezen', ($r['json']['ok'] ?? null) === false);

    // ---------- Modellenbank ----------
    $t->section('Modellenbank');

    $tplName = 'E2E Concept ' . $stamp;
    $docName = 'E2E Handboek ' . $stamp;

    // Testbestanden maken: een echte docx met variabelen en een minimale PDF.
    $docxPath = tempnam(sys_get_temp_dir(), 'tpl_test_') . '.docx';
    $phpWord = new \PhpOffice\PhpWord\PhpWord();
    $section = $phpWord->addSection();
    $section->addText('Aan: {klantnaam}');
    $section->addText('Betreft: concept VPB over {jaar}');
    $writer = WordIOFactory::createWriter($phpWord, 'Word2007');
    $writer->save($docxPath);

    $pdfPath = tempnam(sys_get_temp_dir(), 'tpl_test_') . '.pdf';
    file_put_contents($pdfPath, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
        . "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
        . "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\n"
        . "trailer<</Root 1 0 R/Size 4>>\n%%EOF\n");

    $fakePdfPath = tempnam(sys_get_temp_dir(), 'tpl_test_') . '.pdf';
    file_put_contents($fakePdfPath, 'Dit is geen PDF, maar gewone tekst.');

    $r = $admin->request('GET', '/api/templates.php');
    $t->ok('lijst ophalen', ($r['json']['ok'] ?? null) === true);
    $t->ok('lijst heeft templates-array', is_array($r['json']['data']['templates'] ?? null));
    $t->ok('lijst heeft categories-array', is_array($r['json']['data']['categories'] ?? null));

    $r = $admin->upload('/api/templates.php', [
        'name' => $tplName,
        'category' => 'fiscaal',
        'type' => 'template',
        'template_file' => new CURLFile($docxPath, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'concept.docx'),
    ]);
    $t->ok('sjabloon uploaden', ($r['json']['ok'] ?? null) === true);
    $t->eq('sjabloon type=template', $r['json']['data']['type'] ?? null, 'template');
    $t->eq('sjabloon file_type=docx', $r['json']['data']['file_type'] ?? null, 'docx');
    $t->eq('sjabloon replaced=false', $r['json']['data']['replaced'] ?? null, false);
    $t->ok('sjabloon variabelen gedetecteerd', count($r['json']['data']['variables'] ?? []) >= 2);
    $tplId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('sjabloon heeft id', $tplId > 0);

    $r = $admin->upload('/api/templates.php', [
        'name' => $docName,
        'category' => 'overig',
        'type' => 'document',
        'template_file' => new CURLFile($pdfPath, 'application/pdf', 'handboek.pdf'),
    ]);
    $t->ok('vast document uploaden', ($r['json']['ok'] ?? null) === true);
    $t->eq('document type=document', $r['json']['data']['type'] ?? null, 'document');
    $t->eq('document file_type=pdf', $r['json']['data']['file_type'] ?? null, 'pdf');
    $t->eq('document variabelen leeg', $r['json']['data']['variables'] ?? ['x'], []);
    $docId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('document heeft id', $docId > 0);

    $r = $admin->upload('/api/templates.php', [
        'name' => 'E2E Geen Pdf ' . $stamp,
        'category' => 'overig',
        'type' => 'document',
        'template_file' => new CURLFile($fakePdfPath, 'application/octet-stream', 'nep.pdf'),
    ]);
    $t->ok('nep-PDF afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->upload('/api/templates.php', [
        'name' => 'E2E Pdf Als Sjabloon ' . $stamp,
        'category' => 'overig',
        'type' => 'template',
        'template_file' => new CURLFile($pdfPath, 'application/pdf', 'sjabloon.pdf'),
    ]);
    $t->ok('PDF als sjabloon afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('GET', '/api/templates.php?type=document');
    $t->ok('filter type=document ok', ($r['json']['ok'] ?? null) === true);
    $docRows = array_filter($r['json']['data']['templates'] ?? [], static fn(array $row): bool => ($row['id'] ?? 0) === $docId);
    $docRow = array_values($docRows)[0] ?? null;
    $t->ok('document in lijst met type en pin', is_array($docRow)
        && ($docRow['type'] ?? null) === 'document'
        && is_bool($docRow['is_pinned'] ?? null)
        && is_string($docRow['updated_at'] ?? null) && ($docRow['updated_at'] ?? '') !== '');

    $r = $admin->request('GET', '/api/templates.php?type=document');
    $foundTplInDocumentFilter = false;
    foreach ($r['json']['data']['templates'] ?? [] as $row) {
        if ((int)($row['id'] ?? 0) === $tplId) $foundTplInDocumentFilter = true;
    }
    $t->ok('sjabloon niet in document-filter', $foundTplInDocumentFilter === false);

    $r = $admin->request('GET', '/api/templates.php?search=' . urlencode($tplName));
    $t->ok('zoeken op naam vindt sjabloon', ($r['json']['data']['templates'][0]['id'] ?? null) === $tplId);

    $r = $admin->request('POST', '/api/templates.php', ['action' => 'pin', 'template_id' => $docId, 'pinned' => true]);
    $t->ok('pin document', ($r['json']['ok'] ?? null) === true);
    $t->eq('pin resultaat is_pinned', $r['json']['data']['is_pinned'] ?? null, true);

    $r = $admin->request('POST', '/api/templates.php', ['action' => 'pin', 'template_id' => $docId, 'pinned' => false]);
    $t->ok('unpin document', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('POST', '/api/templates.php', ['action' => 'download', 'template_id' => $tplId]);
    $t->status($r, 'download docx -> 200', 200);
    $t->ok('download docx mime', str_contains($r['content_type'], 'openxmlformats'));

    $r = $admin->request('GET', '/api/templates.php?id=' . $docId . '&action=view');
    $t->status($r, 'view pdf inline -> 200', 200);
    $t->ok('view pdf mime', str_contains($r['content_type'], 'application/pdf'));

    $r = $admin->request('GET', '/api/templates.php?id=' . $tplId . '&action=view');
    $t->status($r, 'view docx inline -> 400', 400);

    $r = $admin->request('GET', '/api/templates.php?id=' . $docId . '&action=download');
    $t->status($r, 'download pdf via GET -> 200', 200);

    // Vervangen: zelfde naam overschrijft het bestaande item.
    $r = $admin->upload('/api/templates.php', [
        'name' => $docName,
        'category' => 'overig',
        'type' => 'document',
        'template_file' => new CURLFile($pdfPath, 'application/pdf', 'handboek-v2.pdf'),
    ]);
    $t->ok('vervangen bij zelfde naam', ($r['json']['ok'] ?? null) === true);
    $t->eq('vervangen geeft zelfde id', $r['json']['data']['id'] ?? null, $docId);
    $t->eq('vervangen replaced=true', $r['json']['data']['replaced'] ?? null, true);

    // Bewerken via PUT: naam + categorie wijzigen zonder opnieuw te uploaden.
    $newDocName = $docName . ' Gewijzigd ' . $stamp;
    $r = $admin->request('PUT', '/api/templates.php?id=' . $docId, ['name' => $newDocName, 'category' => 'accountancy']);
    $t->ok('bewerken naam/categorie', ($r['json']['ok'] ?? null) === true);
    $t->eq('bewerken id', $r['json']['data']['id'] ?? null, $docId);
    $t->eq('bewerken naam', $r['json']['data']['name'] ?? null, $newDocName);
    $t->eq('bewerken categorie', $r['json']['data']['category'] ?? null, 'accountancy');

    $r = $admin->request('GET', '/api/templates.php?search=' . urlencode($newDocName));
    $t->ok('zoeken op nieuwe naam vindt document', ($r['json']['data']['templates'][0]['id'] ?? null) === $docId);

    $r = $admin->request('PUT', '/api/templates.php?id=' . $tplId, ['name' => $newDocName, 'category' => 'fiscaal']);
    $t->ok('bewerken met bestaande naam afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('PUT', '/api/templates.php?id=' . $tplId, ['name' => '', 'category' => 'fiscaal']);
    $t->ok('bewerken zonder naam afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('PUT', '/api/templates.php?id=999999999', ['name' => 'Onbekend', 'category' => 'overig']);
    $t->ok('bewerken onbekend id afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('DELETE', '/api/templates.php?id=' . $tplId);
    $t->ok('sjabloon verwijderen', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('DELETE', '/api/templates.php?id=' . $docId);
    $t->ok('document verwijderen', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('DELETE', '/api/templates.php?id=999999999');
    $t->ok('verwijderen onbekend id afgewezen', ($r['json']['ok'] ?? null) === false);

    foreach ([$docxPath, $pdfPath, $fakePdfPath] as $tmp) {
        @unlink($tmp);
    }

    // ---------- WWFT/AMLR ----------

    $t->section('WWFT/AMLR');

    // De volledige PEP-keten (Art. 42): PEP leidt niet automatisch tot een hoger
    // profiel, maar zolang de verplichte PEP-maatregel (senior approval, herkomst
    // en bestemmingswijze van middelen, monitoring) openstaat, mag het dossier
    // absoluut niet worden goedgekeurd. Pas na het afronden van die maatregel
    // kan het dossier afgerond worden.

    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT PEP Klant $stamp",
        'client_number' => 'WW-' . $stamp,
        'birthdate' => '1985-03-14',
    ]);
    $t->ok('wwft client aanmaken', ($r['json']['ok'] ?? null) === true);
    $wwftClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('wwft client id > 0', $wwftClientId > 0);

    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $wwftClientId]);
    $t->status($r, 'wwft dossier aanmaken', 200);
    $t->ok('wwft dossier create ok', ($r['json']['ok'] ?? null) === true);
    $wwftId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('wwft dossier id > 0', $wwftId > 0);

    require_once __DIR__ . '/../api/db.php';
    $integrationPdo = db();
    $auditIdStmt = $integrationPdo->prepare('SELECT id FROM wwft_audit_trail WHERE dossier_id = ? ORDER BY id DESC LIMIT 1');
    $auditIdStmt->execute([$wwftId]);
    $auditId = (int)$auditIdStmt->fetchColumn();
    $t->ok('WWFT create-auditrecord bestaat voor immutable test', $auditId > 0);
    $updateRejected = false;
    try {
        $integrationPdo->prepare('UPDATE wwft_audit_trail SET action = ? WHERE id = ?')->execute(['tampered', $auditId]);
    } catch (PDOException $e) {
        $updateRejected = ($e->errorInfo[0] ?? '') === '45000';
    }
    $t->ok('database weigert directe UPDATE van WWFT-auditrecord', $updateRejected);
    $deleteRejected = false;
    try {
        $integrationPdo->prepare('DELETE FROM wwft_audit_trail WHERE id = ?')->execute([$auditId]);
    } catch (PDOException $e) {
        $deleteRejected = ($e->errorInfo[0] ?? '') === '45000';
    }
    $t->ok('database weigert directe DELETE van WWFT-auditrecord', $deleteRejected);

    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT Atomic Rollback $stamp",
        'client_number' => 'WA-' . $stamp,
        'birthdate' => '1985-03-14',
    ]);
    $atomicClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('rollback-testklant aangemaakt', $atomicClientId > 0);
    $stepFailureTrigger = 'it_fail_wwft_step_' . $stamp;
    $triggerInstalled = false;
    try {
        $integrationPdo->exec("CREATE TRIGGER `$stepFailureTrigger` BEFORE INSERT ON wwft_steps FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'integration-forced-step-failure'");
        $triggerInstalled = true;
    } catch (PDOException) {
        $triggerInstalled = false;
    }
    $t->ok('tijdelijke stap-fouttrigger geïnstalleerd', $triggerInstalled);
    if ($triggerInstalled) {
        try {
            $failedCreate = $admin->request('POST', '/api/wwft.php', [
                'action' => 'create',
                'client_id' => $atomicClientId,
            ]);
            $t->ok('stapfout meldt dossieraanmaak als mislukt', ($failedCreate['json']['ok'] ?? true) === false);
            $countDossier = $integrationPdo->prepare('SELECT COUNT(*) FROM wwft_dossiers WHERE client_id = ?');
            $countDossier->execute([$atomicClientId]);
            $t->eq('rollback verwijdert half aangemaakt dossier', (int)$countDossier->fetchColumn(), 0);
        } finally {
            $integrationPdo->exec("DROP TRIGGER IF EXISTS `$stepFailureTrigger`");
        }
    }
    $admin->request('DELETE', '/api/clients.php?id=' . $atomicClientId);

    // F3: faalt het schrijven van de WWFT-audittrail, dan moet de mutatie
    // volledig terugdraaien in plaats van stil door te gaan zonder juridisch
    // spoor. De dossieraanmaak gebeurt daarom vóór het installeren van de
    // fouttrigger, zodat alleen de stapmutatie + auditinsert falen.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT Audit Rollback $stamp",
        'client_number' => 'WU-' . $stamp,
        'birthdate' => '1985-03-14',
    ]);
    $auditClientId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $auditClientId]);
    $auditDossierId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('audit-rollback-dossier aangemaakt', $auditDossierId > 0);
    $auditFailureTrigger = 'it_fail_wwft_audit_' . $stamp;
    $auditTriggerInstalled = false;
    try {
        $integrationPdo->exec("CREATE TRIGGER `$auditFailureTrigger` BEFORE INSERT ON wwft_audit_trail FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'integration-forced-audit-failure'");
        $auditTriggerInstalled = true;
    } catch (PDOException) {
        $auditTriggerInstalled = false;
    }
    $t->ok('tijdelijke audit-fouttrigger geïnstalleerd', $auditTriggerInstalled);
    if ($auditTriggerInstalled) {
        try {
            $r = $admin->request('PUT', '/api/wwft.php?id=' . $auditDossierId, [
                'steps' => [['step_number' => 1, 'status' => 'gereed', 'notes' => 'mag niet bewaard blijven']],
            ]);
            $t->ok('auditfout laat stapmutatie mislukken', ($r['json']['ok'] ?? true) === false);

            $auditStepStmt = $integrationPdo->prepare('SELECT status, notes FROM wwft_steps WHERE dossier_id = ? AND step_number = 1');
            $auditStepStmt->execute([$auditDossierId]);
            $auditStepRow = $auditStepStmt->fetch(PDO::FETCH_ASSOC) ?: [];
            $t->eq('auditfout draait stapstatus terug', $auditStepRow['status'] ?? null, 'open');
            $t->ok('auditfout laat geen stapnotitie achter', ($auditStepRow['notes'] ?? null) === null);

            $auditCountStmt = $integrationPdo->prepare('SELECT COUNT(*) FROM wwft_audit_trail WHERE dossier_id = ?');
            $auditCountStmt->execute([$auditDossierId]);
            $t->eq('auditfout schrijft geen extra auditrij', (int)$auditCountStmt->fetchColumn(), 1);
        } finally {
            $integrationPdo->exec("DROP TRIGGER IF EXISTS `$auditFailureTrigger`");
        }
    }

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('nieuw WWFT-dossier bevat direct alle stappen', count($r['json']['data']['steps'] ?? []), 8);

    $r = $admin->request('DELETE', '/api/clients.php?id=' . $wwftClientId);
    $t->status($r, 'client met WWFT-dossier verwijderen wordt geblokkeerd', 409);
    $t->matches('clientverwijdering meldt gekoppeld WWFT-dossier', (string)($r['json']['error'] ?? ''), '/WWFT\/AMLR-dossier aan gekoppeld/');

    $r = $admin->request('DELETE', '/api/wwft.php?id=' . $wwftId);
    $t->status($r, 'WWFT-dossier hard verwijderen wordt geblokkeerd', 409);
    $t->matches('dossierverwijdering meldt gegevensverliesbeveiliging', (string)($r['json']['error'] ?? ''), '/Hard verwijderen.*uitgeschakeld/');
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->ok('WWFT-dossier blijft bestaan na geblokkeerde verwijderingen', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, [
        'relationship_ended_at' => '2026-09-30',
        'relationship_refused_at' => '2026-09-29',
        'steps' => [[
            'step_number' => 1,
            'status' => 'in_progress',
            'reference_folder' => 'P0 - WWFT',
            'reference_detail' => 'KvK-controle.pdf',
            'notes' => 'Controle opnieuw uitgevoerd',
            'data' => ['extra' => 'Bron: handelsregister'],
        ]],
    ]);
    $t->status($r, 'relatie-retentieankers en stap opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('relatie-einddatum wordt teruggeleverd', $r['json']['data']['relationship_ended_at'] ?? null, '2026-09-30');
    $t->eq('relatie-weigeringsdatum wordt teruggeleverd', $r['json']['data']['relationship_refused_at'] ?? null, '2026-09-29');
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $anchorAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (is_array($newValues) && array_key_exists('relationship_ended_at', $newValues)) {
            $anchorAudit = [
                'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
                'new' => $newValues,
            ];
            break;
        }
    }
    $t->ok('audit-snapshot van dossierupdate bestaat', is_array($anchorAudit));
    $t->ok('oude relatie-einddatum expliciet null in audit-snapshot', is_array($anchorAudit['old']) && array_key_exists('relationship_ended_at', $anchorAudit['old']) && $anchorAudit['old']['relationship_ended_at'] === null);
    $t->eq('nieuwe relatie-einddatum in audit-snapshot', $anchorAudit['new']['relationship_ended_at'] ?? null, '2026-09-30');
    $t->ok('oude relatie-weigeringsdatum expliciet null in audit-snapshot', is_array($anchorAudit['old']) && array_key_exists('relationship_refused_at', $anchorAudit['old']) && $anchorAudit['old']['relationship_refused_at'] === null);
    $t->eq('nieuwe relatie-weigeringsdatum in audit-snapshot', $anchorAudit['new']['relationship_refused_at'] ?? null, '2026-09-29');
    $t->eq('oude stapstatus in audit-snapshot', $anchorAudit['old']['steps']['1']['status'] ?? null, 'open');
    $t->eq('nieuwe stapstatus in audit-snapshot', $anchorAudit['new']['steps']['1']['status'] ?? null, 'in_progress');
    $t->ok('oude stapnotitie expliciet null in audit-snapshot', is_array($anchorAudit['old']['steps']['1'] ?? null) && array_key_exists('notes', $anchorAudit['old']['steps']['1']) && $anchorAudit['old']['steps']['1']['notes'] === null);
    $t->eq('nieuwe stapnotitie in audit-snapshot', $anchorAudit['new']['steps']['1']['notes'] ?? null, 'Controle opnieuw uitgevoerd');
    $t->eq('from_status blijft de dossierstatus', $anchorAudit['new']['from_status'] ?? null, 'nieuw');
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, [
        'relationship_ended_at' => 'niet-een-datum',
    ]);
    $t->status($r, 'ongeldige relatie-einddatum geweigerd', 400);

    // De behandelaar-/beoordelaarselectie is leeg als action=users faalt;
    // daarom deze actie expliciet afdekken (users heeft geen 'active'-kolom).
    $wwftWorkerName = 'wwftworker' . $stamp;
    $r = $admin->request('POST', '/api/users.php', ['name' => $wwftWorkerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('wwft-testmedewerker aanmaken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/users.php');
    $wwftWorkerId = (int)(current(array_filter(
        $r['json']['data'] ?? [],
        static fn($u) => ($u['name'] ?? '') === $wwftWorkerName
    ))['id'] ?? 0);
    $t->ok('wwft-testmedewerker id gevonden', $wwftWorkerId > 0);

    $seniorName = 'seniorapprover' . $stamp;
    $seniorPassword = 'SeniorTest1234!';
    $r = $admin->request('POST', '/api/users.php', [
        'name' => $seniorName,
        'password' => $seniorPassword,
        'role' => 'senior_goedkeurder',
    ]);
    $t->ok('senior-goedkeurder aanmaken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/users.php');
    $seniorUserId = (int)(current(array_filter(
        $r['json']['data'] ?? [],
        static fn($u) => ($u['name'] ?? '') === $seniorName
    ))['id'] ?? 0);
    $t->ok('senior-goedkeurder id gevonden', $seniorUserId > 0);

    $seniorProbe = new ApiClient($baseUrl);
    $seniorStart = $seniorProbe->request('POST', '/api/login.php', [
        'name' => $seniorName,
        'password' => $seniorPassword,
    ], false);
    $t->ok('senior-goedkeurder login vereist MFA', ($seniorStart['json']['mfaRequired'] ?? null) === true);
    $senior = new ApiClient($baseUrl);
    $r = $senior->login($seniorName, $seniorPassword);
    $t->status($r, 'senior-goedkeurder MFA-login', 200);
    $t->ok('senior-goedkeurder MFA-login ok', ($r['json']['ok'] ?? null) === true
        && ($r['json']['user']['role'] ?? null) === 'senior_goedkeurder');

    $r = $admin->request('GET', '/api/wwft.php?action=users');
    $t->status($r, 'wwft users-lijst', 200);
    $t->ok('wwft users ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('wwft users is een lijst', is_array($r['json']['data'] ?? null));
    $t->ok('wwft users bevat de medewerker (behandelaar te kiezen)', is_array($r['json']['data'] ?? null)
        && count(array_filter($r['json']['data'], static fn($u) => ($u['name'] ?? '') === $wwftWorkerName
            && (int)($u['id'] ?? 0) === $wwftWorkerId)) === 1);
    $t->ok('wwft users-items hebben id en naam', is_array($r['json']['data'] ?? null)
        && count($r['json']['data']) > 0
        && (int)($r['json']['data'][0]['id'] ?? 0) > 0
        && ($r['json']['data'][0]['name'] ?? '') !== '');
    $t->ok('wwft users geeft geen wachtwoorden of rollen terug', is_array($r['json']['data'] ?? null)
        && count($r['json']['data']) > 0
        && !array_key_exists('password_hash', $r['json']['data'][0])
        && !array_key_exists('role', $r['json']['data'][0]));

    // Behandelaar is daadwerkelijk instelbaar en komt terug in het team.
    // De oorspronkelijke behandelaar (aanmelder bij create) wordt teruggezet,
    // zodat de ~40 latere assertions over dit dossier onveranderd blijven.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $originalHandlerId = (int)($r['json']['data']['handler_id'] ?? 0);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['handler_id' => $wwftWorkerId]);
    $t->status($r, 'wwft behandelaar instellen', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('behandelaar opgeslagen', (int)($r['json']['data']['handler_id'] ?? 0), $wwftWorkerId);
    $t->eq('team.handlerId bevat medewerker', (int)($r['json']['data']['team']['handlerId'] ?? 0), $wwftWorkerId);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['handler_id' => $originalHandlerId]);
    $t->status($r, 'oorspronkelijke behandelaar herstellen', 200);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->status($r, 'wwft dossier detail', 200);
    $t->eq('dossier begint als nieuw', $r['json']['data']['dossier_status'] ?? null, 'nieuw');
    $t->eq('dossier heeft 8 TIKL-stappen', count($r['json']['data']['steps'] ?? []), 8);

    // Werkstroom-snapshot: de server is de enige bron van waarheid; de frontend
    // spiegelt uitsluitend toegestane overgangen en blokkades.
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->ok('detail bevat werkstroom-snapshot', is_array($wf));
    $t->ok('nieuw → in_onderzoek toegestaan', is_array($wf['allowed_statuses'] ?? null) && in_array('in_onderzoek', $wf['allowed_statuses'], true));
    $t->ok('nieuw → goedgekeurd is een toegestane overgang', is_array($wf['allowed_statuses'] ?? null) && in_array('goedgekeurd', $wf['allowed_statuses'], true));
    $t->eq('goedkeuring nog niet klaar (stappen open)', $wf['approval_ready'] ?? null, false);
    $t->ok('blokkades vermeld bij open stappen', is_array($wf['approval_blocked_reasons'] ?? null) && count($wf['approval_blocked_reasons']) >= 1);
    $t->eq('8 stappen nog open in snapshot', count($wf['missing_steps'] ?? []), 8);

    // 1) Nog niet alle stappen gereed -> goedkeuring geweigerd.
    $openSteps = [];
    for ($n = 1; $n <= 8; $n++) $openSteps[] = ['step_number' => $n, 'status' => 'open'];
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['steps' => $openSteps, 'dossier_status' => 'goedgekeurd']);
    $t->ok('goedgekeurd met open stappen -> geweigerd', ($r['json']['ok'] ?? null) === false);
    $t->matches('blokkade melding stappen', (string)($r['json']['error'] ?? ''), '/stappen .*gereed/i');

    $doneSteps = [];
    for ($n = 1; $n <= 8; $n++) $doneSteps[] = ['step_number' => $n, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => "Stap $n afgerond (integratietest)."];
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, [
        'steps' => $doneSteps,
        'purpose' => 'Integratietest: doel en aard van de zakelijke relatie.',
        'conclusion' => 'Integratietest: conclusie van het cliëntonderzoek.',
        'decision' => 'Integratietest: besluit over het aangaan van de relatie.',
    ]);
    $t->status($r, 'alle stappen gereed zetten', 200);
    $t->ok('stappen gereed zetten ok', ($r['json']['ok'] ?? null) === true);

    // 2) Bevestigde PEP-screening activeert de server-afgeleide Art. 42-maatregel.
    $pepFinding = [
        'findingId' => 'PEP_TEST_' . $stamp,
        'type' => 'PEP_MATCH',
        'status' => 'CONFIRMED_MATCH',
        'details' => 'Integratietest: bevestigde PEP-match',
        'screenedAt' => date('Y-m-d H:i:s'),
        'screenedBy' => 1,
        'source' => 'INTEGRATION_TEST',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $wwftId,
        'findings' => [$pepFinding],
    ]);
    $t->status($r, 'bevestigde PEP-screening opslaan', 200);
    $t->ok('PEP-screening activeert servermaatregel', ($r['json']['ok'] ?? null) === true);

    // Test daarnaast dat lijstvervanging de server-afgeleide maatregel niet kan verwijderen.
    $pepMeasure = [
        'measureId' => 'PEP_ENHANCED_CDD',
        'type' => 'PEP_MEASURES',
        'legalBasis' => 'AMLR Art. 42',
        'label' => 'PEP Enhanced Due Diligence',
        'description' => 'Senior management approval, source of wealth/funds verification, enhanced ongoing monitoring',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => true,
        'appliesToProfiles' => ['LOW', 'STANDARD', 'HIGH', 'UNDETERMINED'],
        'requiredActions' => [
            'SENIOR_APPROVAL',
            'SOURCE_OF_WEALTH_VERIFICATION',
            'SOURCE_OF_FUNDS_VERIFICATION',
            'ENHANCED_MONITORING',
        ],
        'completed' => false,
        'status' => 'PENDING',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [$pepMeasure],
    ]);
    $t->status($r, 'PEP-maatregel opslaan', 200);
    if ($r['httpCode'] !== 200) {
        // Zonder deze regel blijft de oorzaak onzichtbaar: alle volgende
        // WWFT-asserties cascading-falen omdat de maatregel ontbreekt.
        $t->ok('PEP-maatregel foutmelding', false, substr($r['raw'], 0, 300));
    }
    $t->ok('PEP-maatregel opslaan ok', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [],
    ]);
    $t->status($r, 'lijstvervanging kan PEP-maatregel niet verwijderen', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $t->ok('PEP-maatregel blijft bestaan na lege vervanging', count($r['json']['data'] ?? []) === 1);
    $t->eq('senior-goedkeuring blijft serververplicht', $r['json']['data'][0]['requiresSeniorApproval'] ?? null, true);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $pendingMeasureAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_mandatory_measures') continue;
        $newMeasures = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (is_array($newMeasures) && ($newMeasures[0]['status'] ?? '') === 'PENDING') {
            $pendingMeasureAudit = [
                'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
                'new' => $newMeasures,
            ];
            break;
        }
    }
    $t->ok('audit-snapshot van verplichte maatregel bestaat', is_array($pendingMeasureAudit));
    $t->ok('oude servermaatregel blijft in audit-snapshot', is_array($pendingMeasureAudit['old'])
        && count($pendingMeasureAudit['old']) === 1
        && ($pendingMeasureAudit['old'][0]['measure_id'] ?? '') === 'PEP_ENHANCED_CDD');
    $t->eq('nieuwe maatregelstatus volledig vastgelegd', $pendingMeasureAudit['new'][0]['status'] ?? null, 'PENDING');

    // 3) Zolang de blokkerende PEP-maatregel openstaat: goedkeuring geweigerd
    //    én de status blijft ongewijzigd (transactie wordt teruggedraaid).
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['dossier_status' => 'goedgekeurd']);
    $t->ok('goedgekeurd met openstaande PEP-maatregel -> geweigerd', ($r['json']['ok'] ?? null) === false);
    $t->matches('blokkade melding maatregel', (string)($r['json']['error'] ?? ''), '/verplichte maatregelen/');

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('status na geweigerde goedkeuring ongewijzigd', $r['json']['data']['dossier_status'] ?? null, 'nieuw');
    $wf2 = $r['json']['data']['workflow'] ?? null;
    $t->ok('blokkerende PEP-maatregel zichtbaar in snapshot', is_array($wf2['blocking_measures'] ?? null) && count($wf2['blocking_measures']) === 1);
    $t->eq('goedkeuring geblokkeerd door PEP-maatregel', $wf2['approval_ready'] ?? null, false);
    $t->ok('blokkadereden voor PEP-maatregel vermeld', is_array($wf2['approval_blocked_reasons'] ?? null) && count($wf2['approval_blocked_reasons']) >= 1);

    // 4) Correct vervolg: de PEP-maatregel afronden (senior approval verleend,
    //    herkomst en bestemmingswijze van middelen vastgesteld, monitoring actief).
    $pepMeasure['completed'] = true;
    $pepMeasure['status'] = 'COMPLETED';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [$pepMeasure],
    ]);
    $t->status($r, 'PEP-maatregel afronden', 200);
    $t->ok('PEP-maatregel afronden ok', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $completedMeasureAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_mandatory_measures') continue;
        $newMeasures = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (is_array($newMeasures) && ($newMeasures[0]['status'] ?? '') === 'COMPLETED') {
            $completedMeasureAudit = [
                'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
                'new' => $newMeasures,
            ];
            break;
        }
    }
    $t->ok('audit-snapshot maatregelafronding bestaat', is_array($completedMeasureAudit));
    $t->eq('oude maatregelstatus vastgelegd', $completedMeasureAudit['old'][0]['status'] ?? null, 'PENDING');
    $t->eq('nieuwe maatregelstatus vastgelegd', $completedMeasureAudit['new'][0]['status'] ?? null, 'COMPLETED');

    // 5) Afronding van de maatregel vervangt de afzonderlijke senior-goedkeuring niet.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['dossier_status' => 'goedgekeurd']);
    $t->ok('goedkeuring zonder seniorbesluit geweigerd', ($r['json']['ok'] ?? null) === false);
    $t->matches('senior-goedkeuring als blokkadereden', (string)($r['json']['error'] ?? ''), '/Senior-goedkeuring ontbreekt/');

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval',
        'dossier_id' => $wwftId,
        'measure_id' => 'PEP_ENHANCED_CDD',
        'approval_note' => 'Niet-senior kan dit besluit niet nemen.',
    ]);
    $t->status($r, 'beheerder kan geen senior-goedkeuring afgeven', 403);

    $r = $senior->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval',
        'dossier_id' => $wwftId,
        'measure_id' => 'PEP_ENHANCED_CDD',
        'approval_note' => 'Herkomst middelen en verscherpte monitoring beoordeeld.',
    ]);
    $t->status($r, 'senior-goedkeuring vastleggen', 200);
    $t->ok('senior-goedkeuring actie ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $approval = $r['json']['data'][0]['seniorApproval'] ?? null;
    $t->ok('senior-goedkeuring wordt teruggeleverd', is_array($approval));
    $t->eq('senior-goedkeuring herleidbaar tot gebruiker', (int)($approval['approvedBy'] ?? 0), $seniorUserId);
    $t->eq('senior-goedkeuringstoelichting opgeslagen', $approval['note'] ?? null, 'Herkomst middelen en verscherpte monitoring beoordeeld.');

    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $t->ok('senior-goedkeuring in WWFT-audittrail', count(array_filter(
        $r['json']['data'] ?? [],
        static fn($row) => ($row['entity'] ?? '') === 'wwft_senior_approvals'
            && ($row['action'] ?? '') === 'approve'
    )) === 1);

    // 6) F6 — segregatie van taken: de behandelaar mag het seniorbesluit niet
    // zelf nemen, en die scheiding mag niet via een teamwijziging omzeild worden.
    $f6Client = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT F6 Klant $stamp",
        'client_number' => 'F6-' . substr($stamp, -10),
        'birthdate' => '1988-01-01',
        'force' => true,
    ]);
    $f6ClientId = (int)($f6Client['json']['data']['id'] ?? 0);
    $t->ok('F6 klant aangemaakt', $f6ClientId > 0);
    $f6Create = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f6ClientId]);
    $f6DossierId = (int)($f6Create['json']['data']['id'] ?? 0);
    $t->ok('F6 dossier aangemaakt', $f6DossierId > 0);
    $f6MeasureId = 'F6_PEP_' . $stamp;
    $f6Measure = [
        'measureId' => $f6MeasureId, 'type' => 'PEP_MEASURES', 'legalBasis' => 'AMLR Art. 42',
        'label' => 'F6 PEP', 'description' => 'F6', 'blocksCompletion' => true,
        'prohibitsRelationship' => false, 'requiresSeniorApproval' => true,
        'appliesToProfiles' => ['STANDARD'], 'requiredActions' => ['SENIOR_APPROVAL'],
        'completed' => false, 'status' => 'PENDING',
    ];

    // 6a) behandelaar == goedkeurder → 409
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f6DossierId, ['handler_id' => $seniorUserId]);
    $t->ok('F6 behandelaar ingesteld op senior-goedkeurder', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures', 'dossier_id' => $f6DossierId, 'measures' => [$f6Measure],
    ]);
    $t->ok('F6 senior-maatregel opgeslagen', ($r['json']['ok'] ?? null) === true);
    $r = $senior->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval', 'dossier_id' => $f6DossierId,
        'measure_id' => $f6MeasureId, 'approval_note' => 'Poging tot zelf-goedkeuring.',
    ]);
    $t->status($r, 'F6 behandelaar kan eigen dossier niet senior-goedkeuren', 409);
    $t->matches('F6 schending meldt segregatie', (string)($r['json']['error'] ?? ''), '/behandelaar/i');

    // 6b) bypass via teamwijziging geblokkeerd: laat de senior eerst onafhankelijk
    // goedkeuren en probeer daarna de senior als behandelaar in te stellen.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f6DossierId, ['handler_id' => $wwftWorkerId]);
    $t->ok('F6 behandelaar op medewerker gezet', ($r['json']['ok'] ?? null) === true);
    $r = $senior->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval', 'dossier_id' => $f6DossierId,
        'measure_id' => $f6MeasureId, 'approval_note' => 'Onafhankelijke goedkeuring.',
    ]);
    $t->status($r, 'F6 onafhankelijke senior-goedkeuring', 200);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f6DossierId, ['handler_id' => $seniorUserId]);
    $t->eq('F6 goedkeurder kan geen behandelaar worden', $r['httpCode'], 400);
    $t->matches('F6 bypass-melding segregatie', (string)($r['json']['error'] ?? ''), '/senior-goedkeurder/i');

    // 7) F5 - autorisatiepoorten. Beleid (bewust, zie F5-besluit): elke ingelogde
    // medewerker mag WWFT-dossiers lezen, wijzigen en aanmaken. Alleen de
    // senior-goedkeurder beslist, alleen de beheerder beheert kantoorcompliance
    // en mag (soft) verwijderen. Deze tests borgen dat die poorten niet stil
    // verdwijnen bij toekomstige wijzigingen.
    $t->section('Autorisatie WWFT (F5)');

    // GET zonder sessie bereikt requireAuth() -> 401. Muterende requests zonder
    // sessie worden door de CSRF-check vóór de auth-check afgewezen -> 403
    // (bestaand patroon, zie de Alert-test/Usage/Fouten-secties).
    $t->status($anon->request('GET', '/api/wwft.php'), 'F5 GET zonder sessie -> 401', 401);
    $t->status($anon->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f6ClientId], false), 'F5 POST zonder sessie -> 403 (CSRF eerst)', 403);
    $t->status($anon->request('PUT', '/api/wwft.php?id=' . $wwftId, ['purpose' => 'F5'], false), 'F5 PUT zonder sessie -> 403 (CSRF eerst)', 403);
    $t->status($anon->request('DELETE', '/api/wwft.php?id=' . $wwftId, null, false), 'F5 DELETE zonder sessie -> 403 (CSRF eerst)', 403);

    // Aparte medewerker (rol 'medewerker') voor de rolgrenzen.
    $f5WorkerName = 'F5medewerker' . $stamp;
    $admin->request('POST', '/api/users.php', ['name' => $f5WorkerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $f5Worker = new ApiClient($baseUrl);
    $f5Login = $f5Worker->login($f5WorkerName, 'Wachtwoord123!');
    $t->ok('F5 medewerker kan inloggen', ($f5Login['json']['ok'] ?? null) === true);

    // Medewerker mag WWFT lezen, aanmaken en wijzigen (geaccepteerd beleid).
    $t->status($f5Worker->request('GET', '/api/wwft.php'), 'F5 medewerker mag dossiers lezen', 200);
    $t->status($f5Worker->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId), 'F5 medewerker mag dossierdetail lezen', 200);
    $f5Client = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT F5 Klant $stamp",
        'client_number' => 'F5-' . substr($stamp, -10),
    ]);
    $f5ClientId = (int)($f5Client['json']['data']['id'] ?? 0);
    $t->ok('F5 klant aangemaakt', $f5ClientId > 0);
    $f5Create = $f5Worker->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f5ClientId]);
    $t->status($f5Create, 'F5 medewerker mag dossier aanmaken', 200);
    $f5DossierId = (int)($f5Create['json']['data']['id'] ?? 0);
    $t->ok('F5 medewerker-dossier aangemaakt', $f5DossierId > 0);
    $f5Update = $f5Worker->request('PUT', '/api/wwft.php?id=' . $f5DossierId, ['purpose' => 'F5 wijziging door medewerker']);
    $t->status($f5Update, 'F5 medewerker mag dossier wijzigen', 200);

    // Medewerker mag geen senior-goedkeuring geven.
    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval',
        'dossier_id' => $wwftId,
        'measure_id' => 'F5_PEP',
    ]);
    $t->status($r, 'F5 medewerker mag geen senior-goedkeuring geven -> 403', 403);

    // Medewerker mag geen kantoorcompliance instellen.
    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => true,
    ]);
    $t->status($r, 'F5 medewerker mag kantoorcompliance niet instellen -> 403', 403);

    // Medewerker mag een dossier niet verwijderen.
    $r = $f5Worker->request('DELETE', '/api/wwft.php?id=' . $wwftId);
    $t->status($r, 'F5 medewerker mag dossier niet verwijderen -> 403', 403);

    $f5WorkerId = fetchUserIdByName($admin, $f5WorkerName);
    if ($f5WorkerId > 0) $admin->request('DELETE', '/api/users.php?id=' . $f5WorkerId);

    // 8) F2 - invoervalidatie van verdenkingen. Voorheen werden type/status/
    // legalBasis stilzwijgend opgeslagen, gaf een ontbrekende suspicionId een
    // SQL-fout en faalde één ongeldig item de hele lijst zonder oorzaak te
    // noemen. De meldingsinhoud blijft leesbaar voor alle ingelogde
    // medewerkers (beleidsbesluit F5), dus dit gaat puur over invoer.
    $t->section('Verdenkingen: invoervalidatie (F2)');

    $f2Client = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT F2 Klant $stamp",
        'client_number' => 'F2-' . substr($stamp, -10),
    ]);
    $f2ClientId = (int)($f2Client['json']['data']['id'] ?? 0);
    $t->ok('F2 klant aangemaakt', $f2ClientId > 0);
    $f2Create = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f2ClientId]);
    $f2DossierId = (int)($f2Create['json']['data']['id'] ?? 0);
    $t->ok('F2 dossier aangemaakt', $f2DossierId > 0);

    $f2Post = static function (array $suspicions) use ($admin, $f2DossierId): array {
        return $admin->request('POST', '/api/wwft.php', [
            'action' => 'suspicions',
            'dossier_id' => $f2DossierId,
            'suspicions' => $suspicions,
        ]);
    };
    $f2Valid = static function (array $overrides = []) use ($stamp): array {
        return array_merge([
            'suspicionId' => 'F2_' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 8)) . $stamp,
            'type' => 'ML_SUSPICION',
            'description' => 'Mogelijke ststructurering via derde partij',
            'status' => 'REPORTED',
        ], $overrides);
    };

    $f2Base = $f2Valid(['description' => '  Basis-melding met spaties  ', 'strReference' => 'F2-REF-1']);
    $r = $f2Post([$f2Base]);
    $t->status($r, 'F2 geldige melding opslaan', 200);

    $r = $f2Post([$f2Valid(['suspicionId' => null])]);
    $t->status($r, 'F2 zonder suspicionId geweigerd', 400);
    $t->matches('F2 meldt het ontbrekende suspicionId', (string)($r['json']['error'] ?? ''), '/suspicionId/');

    $r = $f2Post([$f2Valid(['suspicionId' => '   '])]);
    $t->status($r, 'F2 lege suspicionId geweigerd', 400);

    $r = $f2Post([$f2Valid(['type' => 'ml_suspicion'])]);
    $t->status($r, 'F2 onbekend type geweigerd', 400);
    $t->matches('F2 noemt de toegestane types', (string)($r['json']['error'] ?? ''), '/ML_SUSPICION/');

    $r = $f2Post([$f2Valid(['status' => 'OPEN'])]);
    $t->status($r, 'F2 onbekende status geweigerd', 400);

    $r = $f2Post([$f2Valid(['legalBasis' => 'AMLR Art. 1'])]);
    $t->status($r, 'F2 onbekende legalBasis geweigerd', 400);

    $f2Dup = $f2Valid(['suspicionId' => 'F2_DUP_' . $stamp]);
    $r = $f2Post([$f2Dup, $f2Dup]);
    $t->status($r, 'F2 duplicaat suspicionId geweigerd', 400);
    $t->matches('F2 meldt de herhaalde id', (string)($r['json']['error'] ?? ''), '/herhaalt/');

    $r = $f2Post([$f2Valid(['description' => str_repeat('a', 10001)])]);
    $t->status($r, 'F2 te lange beschrijving geweigerd', 400);
    $t->matches('F2 meldt de maximale lengte', (string)($r['json']['error'] ?? ''), '/10000 tekens/');

    $r = $f2Post([$f2Valid(['description' => ['geen tekst']])]);
    $t->status($r, 'F2 niet-tekstuele beschrijving geweigerd', 400);

    $r = $f2Post(['geen object']);
    $t->status($r, 'F2 item dat geen object is geweigerd', 400);

    $r = $f2Post([$f2Valid(['strReference' => str_repeat('r', 256)])]);
    $t->status($r, 'F2 te lange STR-referentie geweigerd', 400);

    // Geen van de afgewezen lijsten mag iets hebben weggeschreven of gewijzigd.
    $r = $admin->request('GET', '/api/wwft.php?action=suspicions&dossier_id=' . $f2DossierId);
    $t->status($r, 'F2 verdenkingen ophalen', 200);
    $f2Stored = $r['json']['data'] ?? [];
    $t->eq('F2 afgewezen lijsten laten bestaande melding intact', count($f2Stored), 1);
    $t->eq('F2 basis-melding ongewijzigd', (string)($f2Stored[0]['suspicion_id'] ?? ''), (string)$f2Base['suspicionId']);
    $t->eq('F2 beschrijving wordt getrimd opgeslagen', (string)($f2Stored[0]['description'] ?? ''), 'Basis-melding met spaties');
    $t->eq('F2 STR-referentie opgeslagen', (string)($f2Stored[0]['str_reference'] ?? ''), 'F2-REF-1');

    // Metadata-only melding zonder inhoud blijft toegestaan.
    $r = $f2Post([$f2Valid(['description' => '', 'strReference' => 'F2-REF-2', 'legalBasis' => 'Wwft Art. 16'])]);
    $t->status($r, 'F2 metadata-only melding zonder inhoud toegestaan', 200);

    // Clientwijzigingen mogen de server-afgeleide PEP-verplichtingen niet afzwakken.
    $pepMeasure['requiresSeniorApproval'] = false;
    $pepMeasure['blocksCompletion'] = false;
    $pepMeasure['requiredActions'] = [];
    $pepMeasure['legalBasis'] = 'Client supplied';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [$pepMeasure],
    ]);
    $t->status($r, 'clientwijziging maatregel weigert geen serverbeleid', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $savedPepMeasure = $r['json']['data'][0] ?? [];
    $t->eq('senior-goedkeuring blijft verplicht na clientwijziging', $savedPepMeasure['requiresSeniorApproval'] ?? null, true);
    $t->eq('PEP-maatregel blijft blokkerend na clientwijziging', $savedPepMeasure['blocksCompletion'] ?? null, true);
    $t->ok('vereiste acties blijven server-canoniek', in_array('SENIOR_APPROVAL', $savedPepMeasure['requiredActions'] ?? [], true));
    $t->eq('juridische basis blijft server-canoniek', $savedPepMeasure['legalBasis'] ?? null, 'AMLR Art. 42');
    $t->ok('bestaande goedkeuring hoort bij ongewijzigd serverbeleid', is_array($savedPepMeasure['seniorApproval'] ?? null));

    // Identificatie is een harde voorwaarde voor goedkeuring (migratie 052).
    $r = saveIdentityVerification($admin, $wwftId);
    $t->status($r, 'identiteit vastgelegd voor goedkeuring', 200);

    // Na een aparte, herleidbare senior-goedkeuring kan het dossier worden goedgekeurd.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['dossier_status' => 'goedgekeurd']);
    $t->status($r, 'goedgekeurd na voltooiing maatregel', 200);
    $t->ok('goedgekeurd na voltooiing maatregel ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('dossier status is goedgekeurd', $r['json']['data']['dossier_status'] ?? null, 'goedgekeurd');
    $wf3 = $r['json']['data']['workflow'] ?? null;
    $t->ok('goedgekeurd dossier kent herbeoordeling als vervolg', is_array($wf3['allowed_statuses'] ?? null) && in_array('herbeoordeling', $wf3['allowed_statuses'], true));
    $t->ok('goedgekeurd is geen uitvoerbare overgang meer', !in_array('goedgekeurd', $wf3['allowed_statuses'] ?? [], true));

    // 6) De wwft-audittrail is gevuld: create + updates inclusief de statusovergang
    //    (`from_status`) van de goedgekeurde mutatie.
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $t->status($r, 'wwft audittrail ophalen', 200);
    $t->ok('audittrail bevat rijen', count($r['json']['data'] ?? []) >= 1);
    $actions = array_column($r['json']['data'] ?? [], 'action');
    $t->ok('audittrail bevat create', in_array('create', $actions, true));
    $t->ok('audittrail bevat update records', in_array('update', $actions, true));
    $hasFromStatus = false;
    foreach (($r['json']['data'] ?? []) as $row) {
        if (str_contains((string)($row['new_value_json'] ?? ''), '"from_status"')) {
            $hasFromStatus = true;
            break;
        }
    }
    $t->ok('audittrail registreert from_status bij statusovergang', $hasFromStatus);

    // 7) CDD-failures: voeg een UBO_CANNOT_BE_ESTABLISHED toe met onderzoeksstappen.
    $cddFailure = [
        'failureId' => 'CDD_TEST_001',
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'UBO kan niet vastgesteld worden na uitputting identificatiemiddelen',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'KvK uittreksel opgevraagd', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'SUCCESS'],
            ['description' => 'Aandeelhoudersregister gecontroleerd', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'FAILED'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $wwftId,
        'failures' => [$cddFailure],
    ]);
    $t->status($r, 'CDD-failure opslaan', 200);
    if ($r['httpCode'] !== 200) {
        $t->ok('CDD-failure foutmelding', false, substr($r['raw'], 0, 300));
    }
    $t->ok('CDD-failure opslaan ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=cdd_failures&dossier_id=' . $wwftId);
    $t->status($r, 'CDD-failures ophalen', 200);
    $t->ok('CDD-failure UBO_CANNOT_BE_ESTABLISHED aanwezig', count($r['json']['data'] ?? []) === 1);
    $t->eq('onderzoeksstappen bewaard', count($r['json']['data'][0]['investigationSteps'] ?? []), 2);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $cddAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_cdd_failures') continue;
        $cddAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => json_decode((string)($auditRow['new_value_json'] ?? ''), true),
        ];
        break;
    }
    $t->ok('CDD-audit-snapshot bestaat', is_array($cddAudit));
    $t->eq('oude CDD-foutenlijst is leeg', $cddAudit['old'] ?? null, []);
    $auditedInvestigationSteps = json_decode((string)($cddAudit['new'][0]['investigation_steps'] ?? ''), true);
    $t->eq('CDD-audit bewaart onderzoeksstappen', count($auditedInvestigationSteps ?? []), 2);

    // 8) Screening findings: PEP-match activeert automatisch PEP_ENHANCED_CDD.
    $pepFinding = [
        'findingId' => 'SF_PEP_001',
        'type' => 'PEP_MATCH',
        'screenedAt' => date('c'),
        'screenedBy' => 'SYSTEM',
        'status' => 'CONFIRMED_MATCH',
        'details' => 'PEP-match opgevraagd via screening provider',
        'source' => 'PEP Database',
        'regulatorySource' => 'AMLR',
        'legalBasis' => 'AMLR Art. 42',
        'linkedMandatoryMeasures' => ['PEP_ENHANCED_CDD'],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $wwftId,
        'findings' => [$pepFinding],
    ]);
    $t->status($r, 'PEP screening finding opslaan', 200);
    if ($r['httpCode'] !== 200) {
        $t->ok('PEP finding foutmelding', false, substr($r['raw'], 0, 300));
    }
    $t->ok('PEP finding opslaan ok', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $screeningAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_screening_findings') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (!is_array($newValues) || !isset($newValues['findings'])) continue;
        $screeningAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValues,
        ];
        break;
    }
    $t->ok('screening-audit-snapshot bestaat', is_array($screeningAudit));
    $t->ok('oude screeninglijst bevat eerdere bevestigde PEP', is_array($screeningAudit['old']['findings'] ?? null)
        && count($screeningAudit['old']['findings']) === 1
        && ($screeningAudit['old']['findings'][0]['type'] ?? '') === 'PEP_MATCH');
    $t->eq('screening-audit bewaart PEP-finding', $screeningAudit['new']['findings'][0]['type'] ?? null, 'PEP_MATCH');
    $t->eq('screening-audit behoudt afgeronde afgeleide maatregel', $screeningAudit['new']['mandatory_measures'][0]['status'] ?? null, 'COMPLETED');

    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $t->status($r, 'maatregelen na PEP finding', 200);
    $t->ok('PEP_ENHANCED_CDD automatisch geactiveerd', count(array_filter($r['json']['data'] ?? [], fn($m) => $m['measureId'] === 'PEP_ENHANCED_CDD')) === 1);

    $syntheticSuspicion = [
        'suspicionId' => 'STR_TEST_METADATA_ONLY',
        'type' => 'ML_SUSPICION',
        'description' => '',
        'detectedAt' => date('Y-m-d H:i:s'),
        'detectedBy' => 1,
        'status' => 'REPORTED',
        'strReportedAt' => date('Y-m-d H:i:s'),
        'strReference' => 'TEST-ONLY-REF',
        'legalBasis' => 'AMLR Art. 69',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'suspicions',
        'dossier_id' => $wwftId,
        'suspicions' => [$syntheticSuspicion],
    ]);
    $t->status($r, 'synthetische meldmetadata opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $suspicionAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_suspicions') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (!is_array($newValues) || !isset($newValues[0]['suspicion_id'])) continue;
        $suspicionAudit = $newValues[0];
        break;
    }
    $t->ok('verdenkingsaudit-snapshot bestaat', is_array($suspicionAudit));
    $t->eq('verdenkingsaudit bewaart meldreferentie', $suspicionAudit['str_reference'] ?? null, 'TEST-ONLY-REF');
    $t->ok('verdenkingsaudit slaat geen beschrijving op', !array_key_exists('description', $suspicionAudit ?? []));

    // 9) UBO-structuur: opslaan en ophalen.
    $uboStructure = [
        'nodes' => [
            ['id' => 'Test BV', 'type' => 'ENTITY', 'name' => 'Test BV', 'isUbo' => false, 'dataQuality' => 'UNVERIFIED'],
            ['id' => 'Jan Jansen', 'type' => 'PERSON', 'name' => 'Jan Jansen', 'isUbo' => true, 'ownershipPct' => 60, 'controlPct' => 0, 'controlType' => 'SHARES', 'dataQuality' => 'UNVERIFIED', 'nationality' => 'NL'],
        ],
        'edges' => [
            ['from' => 'Test BV', 'to' => 'Jan Jansen', 'ownershipPct' => 60, 'controlPct' => 0, 'controlType' => 'SHARES'],
        ],
        'rootNodeId' => 'Test BV',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_structure',
        'dossier_id' => $wwftId,
        'client_id' => $wwftClientId,
        'nodes' => $uboStructure['nodes'],
        'edges' => $uboStructure['edges'],
        'rootNodeId' => $uboStructure['rootNodeId'],
        'assessment' => [
            'uboIdentified' => true,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'SENIOR_OFFICIAL_DESIGNATED',
            'legalBasis' => ['AMLR Art. 51-60', 'AMLR Art. 57'],
        ],
    ]);
    $t->status($r, 'UBO-structuur opslaan', 200);
    $t->ok('UBO-structuur opslaan ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=ubo_structure&dossier_id=' . $wwftId);
    $t->status($r, 'UBO-structuur ophalen', 200);
    $t->ok('UBO-structuur bevat 2 nodes', count($r['json']['data']['nodes_json'] ?? []) === 2);
    $t->ok('UBO Jan Jansen geïdentificeerd', in_array('Jan Jansen', array_column($r['json']['data']['nodes_json'] ?? [], 'name'), true));
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $initialUboAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_ubo_structure') continue;
        $initialUboAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => json_decode((string)($auditRow['new_value_json'] ?? ''), true),
        ];
        break;
    }
    $t->ok('initieel UBO-audit-snapshot bestaat', is_array($initialUboAudit));
    $t->ok('initiële UBO-audit heeft expliciet geen voorganger', is_array($initialUboAudit) && array_key_exists('old', $initialUboAudit) && $initialUboAudit['old'] === null);
    $t->eq('initiële UBO-audit bevat volledige nodegraaf', count($initialUboAudit['new']['nodes'] ?? []), 2);

    $uboStructure['nodes'][1]['nationality'] = 'BE';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_structure',
        'dossier_id' => $wwftId,
        'client_id' => $wwftClientId,
        'nodes' => $uboStructure['nodes'],
        'edges' => $uboStructure['edges'],
        'rootNodeId' => $uboStructure['rootNodeId'],
        'assessment' => [
            'uboIdentified' => true,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'SENIOR_OFFICIAL_DESIGNATED',
            'legalBasis' => ['AMLR Art. 51-60', 'AMLR Art. 57'],
        ],
    ]);
    $t->status($r, 'UBO-node wijzigen en nieuwe graaf opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $uboUpdateAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_ubo_structure') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (($newValues['nodes'][1]['nationality'] ?? '') !== 'BE') continue;
        $uboUpdateAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValues,
        ];
        break;
    }
    $t->ok('UBO-vervangingssnapshot bestaat', is_array($uboUpdateAudit));
    $t->eq('oude UBO-nodewaarde vastgelegd', $uboUpdateAudit['old']['nodes'][1]['nationality'] ?? null, 'NL');
    $t->eq('nieuwe UBO-nodewaarde vastgelegd', $uboUpdateAudit['new']['nodes'][1]['nationality'] ?? null, 'BE');

    // Eenmanszaken hebben geen UBO-structuur: beide rechtsvormroutes moeten een
    // bestaande graaf laten oplossen voordat de rechtsvorm kan wijzigen.
    $soleClientName = "WWFT Eenmanszaak $stamp";
    $soleClientNumber = 'EZ-' . substr($stamp, -12);
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => $soleClientName,
        'client_number' => $soleClientNumber,
        'birthdate' => '1985-03-14',
        'legal_form' => 'bv',
        'force' => true,
    ]);
    $t->ok('UBO-policy testclient aanmaken', ($r['json']['ok'] ?? null) === true);
    $soleClientId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $soleClientId,
        'legal_form' => 'bv',
    ]);
    $t->status($r, 'UBO-policy testdossier aanmaken', 200);
    $soleDossierId = (int)($r['json']['data']['id'] ?? 0);
    $legacyUbo = [
        'nodes' => [
            ['id' => 'E2E BV', 'type' => 'ENTITY', 'name' => 'E2E BV', 'isUbo' => false],
            ['id' => 'E2E eigenaar', 'type' => 'PERSON', 'name' => 'E2E eigenaar', 'isUbo' => true],
        ],
        'edges' => [
            ['from' => 'E2E BV', 'to' => 'E2E eigenaar', 'ownershipPct' => 100, 'controlPct' => 0, 'controlType' => 'SHARES'],
        ],
        'rootNodeId' => 'E2E BV',
        'assessment' => [
            'uboIdentified' => true,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'SENIOR_OFFICIAL_DESIGNATED',
            'legalBasis' => ['AMLR Art. 51-60'],
        ],
    ];
    $r = $admin->request('POST', '/api/wwft.php', array_merge($legacyUbo, [
        'action' => 'ubo_structure',
        'dossier_id' => $soleDossierId,
        'client_id' => $soleClientId,
    ]));
    $t->status($r, 'UBO-structuur opslaan voor rechtspersoon', 200);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $soleDossierId, ['legal_form' => 'eenmanszaak']);
    $t->status($r, 'dossierrechtsvorm naar eenmanszaak met UBO-graaf blokkeren', 409);
    $r = $admin->request('PUT', '/api/clients.php?id=' . $soleClientId, [
        'name' => $soleClientName,
        'client_number' => $soleClientNumber,
        'birthdate' => '1985-03-14',
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'klantrechtsvorm naar eenmanszaak met UBO-graaf blokkeren', 409);

    $emptyUbo = [
        'nodes' => [],
        'edges' => [],
        'rootNodeId' => '',
        'assessment' => [
            'uboIdentified' => false,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'NOT_INVESTIGATED',
            'legalBasis' => [],
        ],
    ];
    $r = $admin->request('POST', '/api/wwft.php', array_merge($emptyUbo, [
        'action' => 'ubo_structure',
        'dossier_id' => $soleDossierId,
        'client_id' => $soleClientId,
    ]));
    $t->status($r, 'bestaande UBO-graaf expliciet en auditbaar leegmaken', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $soleDossierId);
    $clearedUboAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_ubo_structure') continue;
        $newValue = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (($newValue['nodes'] ?? null) !== []) continue;
        $clearedUboAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValue,
        ];
        break;
    }
    $t->ok('lege UBO-graaf bewaart oude gegevens in audit-snapshot', is_array($clearedUboAudit)
        && count($clearedUboAudit['old']['nodes'] ?? []) === 2
        && ($clearedUboAudit['new']['nodes'] ?? null) === []);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $soleDossierId, ['legal_form' => 'eenmanszaak']);
    $t->status($r, 'dossierrechtsvorm na leegmaken wijzigen', 200);
    $r = $admin->request('PUT', '/api/clients.php?id=' . $soleClientId, [
        'name' => $soleClientName,
        'client_number' => $soleClientNumber,
        'birthdate' => '1985-03-14',
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'klantrechtsvorm na leegmaken wijzigen', 200);
    $r = $admin->request('POST', '/api/wwft.php', array_merge($legacyUbo, [
        'action' => 'ubo_structure',
        'dossier_id' => $soleDossierId,
        'client_id' => $soleClientId,
    ]));
    $t->status($r, 'nieuwe UBO-structuur voor eenmanszaak blokkeren', 409);

    // 10) RegulatoryContext wordt bij opslaan geregistreerd (wordt getriggerd door detail-save in UI,
    //     hier testen we de GET/POST direct).
    $regContext = [
        'framework' => 'WWFT',
        'assessmentDate' => date('Y-m-d'),
        'applicableRulesetVersion' => 'WWFT-2023',
        'applicableArticles' => ['Art. 3', 'Art. 4', 'Art. 5', 'Art. 6', 'Art. 13', 'Art. 14', 'Art. 15', 'Art. 16', 'Art. 17', 'Art. 18', 'Art. 19', 'Art. 20', 'Art. 21', 'Art. 22', 'Art. 23', 'Art. 24', 'Art. 25', 'Art. 26', 'Art. 27', 'Art. 28', 'Art. 29', 'Art. 30', 'Art. 31', 'Art. 32', 'Art. 33', 'Art. 34', 'Art. 35', 'Art. 36', 'Art. 37', 'Art. 38', 'Art. 39', 'Art. 40', 'Art. 41', 'Art. 42', 'Art. 43', 'Art. 44', 'Art. 45', 'Art. 46', 'Art. 47', 'Art. 48', 'Art. 49', 'Art. 50', 'Art. 51', 'Art. 52', 'Art. 53', 'Art. 54', 'Art. 55', 'Art. 56', 'Art. 57', 'Art. 58', 'Art. 59', 'Art. 60', 'Art. 61', 'Art. 62', 'Art. 63', 'Art. 64', 'Art. 65', 'Art. 66', 'Art. 67', 'Art. 68', 'Art. 69', 'Art. 70', 'Art. 71', 'Art. 72', 'Art. 73', 'Art. 74', 'Art. 75', 'Art. 76', 'Art. 77', 'Art. 78', 'Art. 79', 'Art. 80', 'Art. 81', 'Art. 82', 'Art. 83', 'Art. 84', 'Art. 85', 'Art. 86', 'Art. 87', 'Art. 88', 'Art. 89', 'Art. 90', 'Art. 91', 'Art. 92', 'Art. 93', 'Art. 94', 'Art. 95', 'Art. 96', 'Art. 97', 'Art. 98', 'Art. 99', 'Art. 100'],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'regulatory_context',
        'dossier_id' => $wwftId,
        'context' => $regContext,
    ]);
    $t->status($r, 'RegulatoryContext opslaan', 200);
    $t->ok('RegulatoryContext opslaan ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $wwftId);
    $t->status($r, 'RegulatoryContext ophalen', 200);
    $t->eq('framework WWFT', $r['json']['data']['framework'] ?? null, 'WWFT');
    $t->ok('applicableArticles aanwezig', is_array($r['json']['data']['applicable_articles'] ?? null) && count($r['json']['data']['applicable_articles']) > 0);

    // Testmedewerker weer opruimen; het dossier houdt handler_id via ON DELETE/SET NULL vast,
    // dus de opruiming mag de dossier-asserties hierboven niet terugdraaien.
    $r = $admin->request('DELETE', '/api/users.php?id=' . $wwftWorkerId);
    $t->ok('wwft-testmedewerker opruimen', ($r['json']['ok'] ?? null) === true);

    // ========== NEGATIEVE API TESTS ==========
    $t->section('WWFT/AMLR - Negatieve tests');

    /**
     * Elke negatieve test draait op een EIGEN, vers dossier.
     *
     * De statusmachine is terminaal: zodra een dossier `goedgekeurd` of
     * `geweigerd` is, zijn verdere overgangen geblokkeerd. Een gedeeld
     * dossier maakt de scenario's dus afhankelijk van elkaar; de oude
     * volgorde faalde daardoor op state, niet op gedrag.
     *
     * @return array{0:int,1:int} [clientId, dossierId]
     */
    $freshDossier = function (int $readySteps = 0) use ($admin, $stamp, $t): array {
        static $seq = 0;
        $seq++;
        // client_number is VARCHAR(20): houd het grootste deel van de stamp kort.
        // 'force' is nodig omdat de namen bewust op elkaar lijken; anders
        // weigert clients.php de aanmaak met een similariteitswaarschuwing.
        $r = $admin->request('POST', '/api/clients.php', [
            'name' => "WWFT negatief $stamp-$seq",
            'client_number' => 'N' . substr($stamp, -10) . '-' . $seq,
            'birthdate' => '1990-05-05',
            'force' => true,
        ]);
        $clientId = (int)($r['json']['data']['id'] ?? 0);
        if ($clientId <= 0) {
            $t->ok("verse klant $seq aanmaken", false, 'HTTP ' . $r['httpCode'] . ': ' . substr($r['raw'], 0, 300));
            return [0, 0];
        }
        $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $clientId]);
        $dossierId = (int)($r['json']['data']['id'] ?? 0);
        if ($dossierId <= 0) {
            $t->ok("verse dossier $seq aanmaken", false, 'HTTP ' . $r['httpCode'] . ': ' . (string)($r['json']['error'] ?? 'geen id'));
            return [$clientId, 0];
        }
        if ($readySteps > 0) {
            $steps = [];
            for ($n = 1; $n <= $readySteps; $n++) {
                // reference_folder is de vaste opslagmap in het permanente dossier
                // en wordt server-side gevalideerd tegen 'P0 - WWFT' of 'anders'.
                // Een map alleen telt niet als vastlegging: de server eist notes
                // óf reference_detail per afgeronde stap, dus de fixture levert een
                // notitie mee.
                $steps[] = [
                    'step_number' => $n,
                    'status' => 'gereed',
                    'reference_folder' => 'P0 - WWFT',
                    'notes' => "Stap $n onderzocht en vastgelegd (negatieve testfixture).",
                ];
            }
            $s = $admin->request('PUT', '/api/wwft.php?id=' . $dossierId, ['steps' => $steps]);
            if (($s['json']['ok'] ?? null) !== true) {
                $t->ok("stappen gereed zetten op dossier $seq", false, substr($s['raw'], 0, 300));
            }
        }
        // Kern van het cliëntonderzoek vastleggen, zodat de goedkeuringsgate
        // voor $freshDossier(8) alleen door de te testen invariant wordt
        // geblokkeerd en niet door ontbrekende dossierinhoud.
        $c = $admin->request('PUT', '/api/wwft.php?id=' . $dossierId, [
            'purpose' => 'Advies en dienstverlening voor de negatieve testfixture.',
            'conclusion' => 'Geen verhoogd risico vastgesteld in de negatieve testfixture.',
            'decision' => 'Relatie mag worden aangegaan volgens de negatieve testfixture.',
            'kvk_number' => '12345678',
        ]);
        if (($c['json']['ok'] ?? null) !== true) {
            $t->ok("dossierinhoud vastleggen op dossier $seq", false, substr($c['raw'], 0, 300));
        }
        // Een volledig dossier is pas goedkeurbaar als de identificatie van de
        // cliënt ook is vastgelegd (migratie 052). Bij een onvolledige fixture
        // laten we dit bewust weg, zodat de te testen invariant de enige
        // blokkade blijft.
        if ($readySteps >= 8) {
            saveIdentityVerification($admin, $dossierId);
        }
        return [$clientId, $dossierId];
    };

    // 1. PUT dossier_status=goedgekeurd zonder alle stappen → 400
    [, $d1] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder stappen → 400', $r['httpCode'], 400);
    $t->matches('foutmelding over stappen', (string)($r['json']['error'] ?? ''), '/stappen .*gereed/i');

    // 2. geweigerd → daarna goedgekeurd (terminal state) → 400
    [, $d2] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d2, ['dossier_status' => 'geweigerd']);
    $t->eq('geweigerd zetten OK', ($r['json']['ok'] ?? null), true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d2, ['dossier_status' => 'goedgekeurd']);
    $t->eq('geweigerd → goedgekeurd geweigerd (terminal)', $r['httpCode'], 400);

    // 3. snapshot approval_ready moet overeenkomen met PUT-acceptatie
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d2);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = false na geweigerd', $wf['approval_ready'] ?? null, false);

    // 4. PENDING measure met blocksCompletion → goedkeuring geweigerd
    [, $d3] = $freshDossier(8);
    $blockMeasure = [
        'measureId' => 'TEST_BLOCK_' . $stamp,
        'type' => 'TEST_BLOCK',
        'legalBasis' => 'TEST',
        'label' => 'Test Block Measure',
        'description' => 'Test measure that blocks completion',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => false,
        'appliesToProfiles' => ['STANDARD'],
        'requiredActions' => ['TEST_ACTION'],
        'completed' => false,
        'status' => 'PENDING',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $d3,
        'measures' => [$blockMeasure],
    ]);
    $t->ok('block measure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met PENDING block measure → 400', $r['httpCode'], 400);
    $t->matches('blokkade melding measure', (string)($r['json']['error'] ?? ''), '/verplichte maatregelen/i');

    // 5. COMPLETED measure → goedkeuring mogelijk
    $blockMeasure['completed'] = true;
    $blockMeasure['status'] = 'COMPLETED';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $d3,
        'measures' => [$blockMeasure],
    ]);
    $t->ok('measure COMPLETED zetten', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd na COMPLETED measure → 200', $r['httpCode'], 200);
    $t->ok('goedgekeurd OK', ($r['json']['ok'] ?? null) === true);

    // 6. WAIVED measure → goedkeuring mogelijk
    [, $d4] = $freshDossier(8);
    $waivedMeasure = [
        'measureId' => 'TEST_WAIVED_' . $stamp,
        'type' => 'TEST_WAIVED',
        'legalBasis' => 'TEST',
        'label' => 'Test Waived Measure',
        'description' => 'Test measure waived',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => false,
        'appliesToProfiles' => ['STANDARD'],
        'requiredActions' => ['TEST_ACTION'],
        'completed' => false,
        'status' => 'WAIVED',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $d4,
        'measures' => [$waivedMeasure],
    ]);
    $t->ok('waived measure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d4, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met WAIVED measure → 200', $r['httpCode'], 200);

    // 7. CDD failure UBO_CANNOT_BE_ESTABLISHED zonder investigationSteps → 400
    [, $d5] = $freshDossier(0);
    $badCdd = [
        'failureId' => 'BAD_CDD_' . $stamp,
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'Test zonder stappen',
        'status' => 'OPEN',
        'investigationSteps' => [],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $d5,
        'failures' => [$badCdd],
    ]);
    $t->eq('CDD failure zonder stappen → 400', $r['httpCode'], 400);
    $t->matches('foutmelding investigationSteps', (string)($r['json']['error'] ?? ''), '/investigationSteps/i');

    // 8. CDD failure met ongeldige investigation result → 400
    $badCdd2 = [
        'failureId' => 'BAD_CDD2_' . $stamp,
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'Test met ongeldig result',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'Stap 1', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'INVALID'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $d5,
        'failures' => [$badCdd2],
    ]);
    $t->eq('CDD failure met INVALID result → 400', $r['httpCode'], 400);
    $t->matches('foutmelding result', (string)($r['json']['error'] ?? ''), '/resultaat/i');

    // 9. CDD failure SENIOR_OFFICIAL_DESIGNATED met BLOCK_RELATIONSHIP consequence → 400
    $badCdd3 = [
        'failureId' => 'BAD_CDD3_' . $stamp,
        'type' => 'SENIOR_OFFICIAL_DESIGNATED',
        'details' => 'Test senior official met verkeerde consequence',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'Stap 1', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'SUCCESS'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $d5,
        'failures' => [$badCdd3],
    ]);
    $t->eq('SENIOR_OFFICIAL_DESIGNATED met BLOCK_RELATIONSHIP → 400', $r['httpCode'], 400);
    $t->matches('foutmelding senior official', (string)($r['json']['error'] ?? ''), '/beëindigt de relatie niet/i');

    // 10. Screening POTENTIAL_SANCTIONS_MATCH → geen auto measure
    $potentialFinding = [
        'findingId' => 'SF_POT_' . $stamp,
        'type' => 'POTENTIAL_SANCTIONS_MATCH',
        'screenedAt' => date('c'),
        'screenedBy' => 'SYSTEM',
        'status' => 'POTENTIAL_MATCH',
        'details' => 'Potentiële match',
        'source' => 'Test',
        'regulatorySource' => 'WET',
        'legalBasis' => 'Sanctiewetten',
        'linkedMandatoryMeasures' => [],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $d5,
        'findings' => [$potentialFinding],
    ]);
    $t->ok('potential sanctions finding opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $d5);
    $t->eq('geen SANCTIONS_COMPLIANCE voor potential match', count(array_filter($r['json']['data'] ?? [], fn($m) => ($m['measureId'] ?? null) === 'SANCTIONS_COMPLIANCE')), 0);

    // 11. Screening ADVERSE_MEDIA → geen auto measure, geen auto HIGH
    $adverseFinding = [
        'findingId' => 'SF_ADV_' . $stamp,
        'type' => 'ADVERSE_MEDIA',
        'screenedAt' => date('c'),
        'screenedBy' => 'SYSTEM',
        'status' => 'REVIEW_REQUIRED',
        'details' => 'Adverse media',
        'source' => 'Test Media',
        'regulatorySource' => 'INTERNAL_POLICY',
        'linkedMandatoryMeasures' => [],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $d5,
        'findings' => [$adverseFinding],
    ]);
    $t->ok('adverse media finding opslaan', ($r['json']['ok'] ?? null) === true);

    // 12. UBO ongeldige determinationStatus → 400
    [$c6, $d6] = $freshDossier(0);
    $badUbo = [
        'nodes' => [['id' => 'Test', 'type' => 'ENTITY', 'name' => 'Test', 'isUbo' => false]],
        'edges' => [],
        'rootNodeId' => 'Test',
        'assessment' => [
            'uboIdentified' => false,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'INVALID_STATUS',
            'legalBasis' => [],
        ],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_structure',
        'dossier_id' => $d6,
        'client_id' => $c6,
        'nodes' => $badUbo['nodes'],
        'edges' => $badUbo['edges'],
        'rootNodeId' => $badUbo['rootNodeId'],
        'assessment' => $badUbo['assessment'],
    ]);
    $t->eq('UBO ongeldige determinationStatus → 400', $r['httpCode'], 400);
    $t->matches('foutmelding determinationStatus', (string)($r['json']['error'] ?? ''), '/determinationStatus/i');

    // 13. RegulatoryContext: de server leidt het regime af uit de beoordelingsdatum.
    //     Voor 2027-07-10 geldt WWFT, vanaf die datum AMLR — de client levert geen
    //     framework mee, de server berekent het.
    [, $d7] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $d7);
    $t->status($r, 'RegulatoryContext ophalen', 200);
    $t->eq('framework WWFT zonder assessmentDate', $r['json']['data']['framework'] ?? null, 'WWFT');

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'regulatory_context',
        'dossier_id' => $d7,
        'context' => [
            'assessmentDate' => '2027-07-09',
            'applicableArticles' => [['article' => 'Art. 21']],
            'regulatoryContext' => [],
        ],
    ]);
    $t->ok('regulatory context met WWFT-datum opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $d7);
    $t->eq('framework WWFT voor 2027-07-10', $r['json']['data']['framework'] ?? null, 'WWFT');
    $t->ok('applicableArticles aanwezig', is_array($r['json']['data']['applicable_articles'] ?? null) && count($r['json']['data']['applicable_articles']) > 0);

    // Grensdatum: exact 2027-07-10 is al AMLR.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'regulatory_context',
        'dossier_id' => $d7,
        'context' => [
            'assessmentDate' => '2027-07-10',
            'applicableArticles' => [['article' => 'Art. 4']],
            'regulatoryContext' => [],
        ],
    ]);
    $t->ok('regulatory context met AMLR-datum opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $d7);
    $t->eq('framework AMLR vanaf 2027-07-10', $r['json']['data']['framework'] ?? null, 'AMLR');
    $t->eq('regime-kolom volgt afgeleid framework', $r['json']['data']['regime'] ?? null, 'AMLR');
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $d7);
    $regulatoryAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_dossiers') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (($newValues['regime'] ?? '') !== 'AMLR') continue;
        $regulatoryAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValues,
        ];
        break;
    }
    $t->ok('regimewissel audit-snapshot bestaat', is_array($regulatoryAudit));
    $t->eq('oude regime in audit-snapshot', $regulatoryAudit['old']['regime'] ?? null, 'WWFT');
    $t->eq('server-afgeleid nieuwe regime in audit-snapshot', $regulatoryAudit['new']['regime'] ?? null, 'AMLR');

    // 14. Detail + workflow-snapshot laden voor een vers dossier zonder Fase-4-data
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d7);
    $t->ok('detail laadt zonder error', ($r['json']['ok'] ?? null) === true);
    $t->ok('snapshot aanwezig', is_array($r['json']['data']['workflow'] ?? null));

    // ========== F4: ACTORVELDEN SERVER-SIDE ==========
    // Wie een actie uitvoert mag nooit door de client bepaald worden. Voor elk
    // endpoint sturen we een spook-gebruikers-id mee en bewijzen we dat de
    // server de ingelogde gebruiker (admin = 1) vastlegt.
    $t->section('Actorvelden server-side (F4)');
    [, $fa] = $freshDossier(0);
    $spoof = 987654;

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'risk_factors',
        'dossier_id' => $fa,
        'factors' => [[
            'factorId' => 'RF_F4_' . $stamp, 'category' => 'TEST', 'code' => 'f4',
            'label' => 'F4', 'impact' => 'NEUTRAL', 'source' => 'USER',
            'assessedBy' => $spoof, 'version' => '1.0',
        ]],
    ]);
    $t->ok('F4 risk_factors opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $fa);
    $t->eq('F4 risk_factors negeert client-assessedBy', $r['json']['data'][0]['assessedBy'] ?? null, 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $fa,
        'measures' => [[
            'measureId' => 'F4_MEASURE_' . $stamp, 'type' => 'TEST', 'legalBasis' => 'TEST',
            'label' => 'F4', 'description' => 'F4', 'blocksCompletion' => false,
            'prohibitsRelationship' => false, 'requiresSeniorApproval' => false,
            'appliesToProfiles' => ['STANDARD'], 'requiredActions' => [],
            'completed' => true, 'status' => 'COMPLETED', 'completedBy' => $spoof,
        ]],
    ]);
    $t->ok('F4 mandatory_measures opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $fa);
    $f4Measure = null;
    foreach (($r['json']['data'] ?? []) as $m) {
        if (($m['measureId'] ?? '') === 'F4_MEASURE_' . $stamp) { $f4Measure = $m; break; }
    }
    $t->eq('F4 mandatory_measures negeert client-completedBy', $f4Measure['completedBy'] ?? null, 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $fa,
        'findings' => [[
            'findingId' => 'F4_FINDING_' . $stamp, 'type' => 'ADVERSE_MEDIA',
            'screenedAt' => date('c'), 'screenedBy' => $spoof, 'status' => 'REVIEW_REQUIRED',
            'details' => 'F4', 'source' => 'Test', 'regulatorySource' => 'INTERNAL_POLICY',
            'reviewedAt' => date('c'), 'reviewedBy' => $spoof,
        ]],
    ]);
    $t->ok('F4 screening_findings opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=screening_findings&dossier_id=' . $fa);
    $f4Finding = $r['json']['data'][0] ?? [];
    $t->eq('F4 screening_findings negeert client-screenedBy', (string)($f4Finding['screened_by'] ?? ''), '1');
    $t->eq('F4 screening_findings negeert client-reviewedBy', (int)($f4Finding['reviewed_by'] ?? 0), 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $fa,
        'failures' => [[
            'failureId' => 'F4_CDD_' . $stamp, 'type' => 'UBO_CANNOT_BE_ESTABLISHED',
            'details' => 'F4', 'detectedAt' => date('c'), 'detectedBy' => $spoof,
            'status' => 'RESOLVED', 'consequence' => 'REQUEST_ADDITIONAL_INFO',
            'investigationSteps' => [
                ['description' => 'F4 stap', 'performedAt' => date('c'), 'performedBy' => 1, 'result' => 'SUCCESS'],
            ],
            'resolvedAt' => date('c'), 'resolvedBy' => $spoof, 'resolution' => 'opgelost',
        ]],
    ]);
    $t->ok('F4 cdd_failures opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=cdd_failures&dossier_id=' . $fa);
    $f4Cdd = $r['json']['data'][0] ?? [];
    $t->eq('F4 cdd_failures negeert client-detectedBy', $f4Cdd['detectedBy'] ?? null, 1);
    $t->eq('F4 cdd_failures negeert client-resolvedBy', $f4Cdd['resolvedBy'] ?? null, 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'suspicions',
        'dossier_id' => $fa,
        'suspicions' => [[
            'suspicionId' => 'F4_STR_' . $stamp, 'type' => 'ML_SUSPICION', 'description' => '',
            'detectedAt' => date('c'), 'detectedBy' => $spoof, 'status' => 'REPORTED',
            'strReportedAt' => date('c'), 'strReference' => 'F4-REF', 'legalBasis' => 'AMLR Art. 69',
        ]],
    ]);
    $t->ok('F4 suspicions opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=suspicions&dossier_id=' . $fa);
    $t->eq('F4 suspicions negeert client-detectedBy', (int)($r['json']['data'][0]['detected_by'] ?? 0), 1);

    // ========== SNAPSHOT VS SAVE INVARIANT TEST ==========
    // Bewijs dat snapshot.approval_ready exact overeenkomt met PUT-acceptatie voor 'goedgekeurd'.
    // Ook hier geldt: elk invariant krijgt een eigen dossier, anders bewijst de
    // test de volgorde van de vorige test in plaats van de snapshot-logica.
    $t->section('Snapshot vs Save Invariant');

    // Test 1: alles compleet → approval_ready = true → PUT goedgekeurd = 200
    [, $i1] = $freshDossier(8);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->ok('snapshot approval_ready = true na alle checks', ($wf['approval_ready'] ?? null) === true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 200 wanneer approval_ready=true', $r['httpCode'], 200);
    $t->ok('PUT ok', ($r['json']['ok'] ?? null) === true);


    // Test 2: Open blocking measure → approval_ready = false → PUT goedgekeurd = 400
    [, $i2] = $freshDossier(8);
    $blockMeasure2 = [
        'measureId' => 'INVARIANT_BLOCK_' . $stamp,
        'type' => 'TEST',
        'legalBasis' => 'TEST',
        'label' => 'Invariant Test Block',
        'description' => 'Test measure for invariant',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => false,
        'appliesToProfiles' => ['STANDARD'],
        'requiredActions' => ['TEST'],
        'completed' => false,
        'status' => 'PENDING',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $i2,
        'measures' => [$blockMeasure2],
    ]);
    $t->ok('test block measure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i2);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('approval_ready = false met open measure', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i2, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 met open measure', $r['httpCode'], 400);

    // Test 3: Open CDD failure → approval_ready = false → PUT goedgekeurd = 400
    [, $i3] = $freshDossier(8);
    $cddFailure = [
        'failureId' => 'INVARIANT_CDD_' . $stamp,
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'Test CDD failure for invariant',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'Stap 1', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'SUCCESS'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $i3,
        'failures' => [$cddFailure],
    ]);
    $t->ok('CDD failure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('approval_ready = false met open CDD', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 met open CDD', $r['httpCode'], 400);

    // Test 4: onvolledige stappen → approval_ready = false → PUT goedgekeurd = 400
    [, $i4] = $freshDossier(8);
    $openSteps = [];
    for ($n = 1; $n <= 8; $n++) $openSteps[] = ['step_number' => $n, 'status' => 'open'];
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i4, ['steps' => $openSteps]);
    $t->ok('stappen open zetten', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i4);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('approval_ready = false met open stappen', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i4, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 met open stappen', $r['httpCode'], 400);

    // Test 5: terminale status 'geweigerd' → goedgekeurd niet meer toegestaan
    [, $i5] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i5, ['dossier_status' => 'geweigerd']);
    $t->ok('status geweigerd', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i5);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('goedgekeurd niet in allowed_statuses voor geweigerd', in_array('goedgekeurd', $wf['allowed_statuses'] ?? [], true), false);
    $t->eq('approval_ready = false voor terminal status', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i5, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 voor terminal status', $r['httpCode'], 400);

    // Test 6: review_due is een waarschuwing, geen blokkade (vereist datummanipulatie,
    // daarom alleen gecontroleerd of de snapshot de velden levert).
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->ok('snapshot levert review_due', array_key_exists('review_due', $wf ?? []));
    $t->ok('snapshot levert next_review_date', array_key_exists('next_review_date', $wf ?? []));

    // ========== REVIEWTERMUIJN AFGELEID UIT RISICOKLASSE (AMLR art. 26 lid 2) ==========
    // Kantoorbeleid: hoog 1 jaar, standaard 2 jaar, laag 5 jaar. De server leidt
    // de datum af vanaf het anker (laatste reviewdatum, anders created_at) en
    // weigert een clientwaarde die daarvan afwijkt.
    $t->section('Reviewtermijn uit risicoklasse');

    // Onafhankelijke herekening van het beleid; bewijst dat de server regelt.
    $expectedReview = function (string $anchor, int $months): string {
        $d = DateTimeImmutable::createFromFormat('!Y-m-d', $anchor, new DateTimeZone('UTC'));
        if ($d === false) $d = new DateTimeImmutable('today', new DateTimeZone('UTC'));
        return $d->modify('first day of this month')->modify('+' . $months . ' months')->format('Y-m-d');
    };

    [, $rv1] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $d = $r['json']['data'] ?? [];
    $createdDay = substr((string)($d['created_at'] ?? date('Y-m-d')), 0, 10);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['risk_class' => 'hoog']);
    $t->eq('PUT risicoklasse hoog = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('snapshot review_interval_months = 12 bij hoog risico', $wf['review_interval_months'] ?? null, 12);
    $t->eq(
        'next_review_date = anker + 12 maanden (hoog risico)',
        $wf['next_review_date'] ?? null,
        $expectedReview($createdDay, 12)
    );
    $t->eq('snapshot derived_review_date komt overeen', $wf['derived_review_date'] ?? null, $expectedReview($createdDay, 12));
    $t->eq('snapshot review_in_policy = true na afleiding', $wf['review_in_policy'] ?? null, true);
    $t->eq('snapshot review_anchor_date is created_at', $wf['review_anchor_date'] ?? null, $createdDay);

    // Een clientdatum die buiten het beleid valt wordt geweigerd, niet stilzwijgend
    // overgeschreven: anders zou 2030 stilzwijgend geaccepteerd worden.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['next_review_date' => '2030-01-01']);
    $t->eq('afwijkende next_review_date wordt geweigerd', $r['httpCode'], 409);
    $t->ok(
        'weigering noemt de afgeleide datum',
        str_contains((string)($r['json']['error'] ?? ''), $expectedReview($createdDay, 12))
    );
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $t->eq(
        'datum blijft ongewijzigd na geweigerde PUT',
        $r['json']['data']['workflow']['next_review_date'] ?? null,
        $expectedReview($createdDay, 12)
    );

    // Anker verschuift met de laatste reviewdatum; risicoklasse bepaalt het interval.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, [
        'last_review_date' => '2026-03-15',
        'risk_class' => 'laag',
    ]);
    $t->eq('PUT laatste reviewdatum + laag risico = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('last_review_date wordt opgeslagen', $r['json']['data']['last_review_date'] ?? null, '2026-03-15');
    $t->eq('snapshot review_anchor_date volgt laatste reviewdatum', $wf['review_anchor_date'] ?? null, '2026-03-15');
    $t->eq('snapshot review_interval_months = 60 bij laag risico', $wf['review_interval_months'] ?? null, 60);
    $t->eq(
        'next_review_date = laatste review + 60 maanden (laag risico)',
        $wf['next_review_date'] ?? null,
        $expectedReview('2026-03-15', 60)
    );

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['risk_class' => 'standaard']);
    $t->eq('PUT risicoklasse standaard = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('snapshot review_interval_months = 24 bij standaard risico', $wf['review_interval_months'] ?? null, 24);
    $t->eq(
        'next_review_date = laatste review + 24 maanden (standaard risico)',
        $wf['next_review_date'] ?? null,
        $expectedReview('2026-03-15', 24)
    );

    // Zonder vastgestelde risicoklasse blijft het korte interval gelden: een
    // niet-beoordeeld dossier mag niet stilzwijgend vijf jaar krijgen.
    [, $rv2] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv2, ['risk_class' => null]);
    $t->eq('PUT zonder risicoklasse = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv2);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('niet-beoordeeld dossier valt terug op 12 maanden', $wf['review_interval_months'] ?? null, 12);

    // De termijn verschuift niet bij het opslaan van een ongerelateerd veld.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['purpose' => 'Ongerelateerde wijziging ' . $stamp]);
    $t->eq('PUT ongerelateerd veld = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $t->eq(
        'reviewdatum blijft stabiel na ongerelateerde opslag',
        $r['json']['data']['workflow']['next_review_date'] ?? null,
        $expectedReview('2026-03-15', 24)
    );

    // De verschuiving is auditbaar als next_review_date door het beleid verandert.
    $audit = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $rv1 . '&limit=50');
    $entries = $audit['json']['data'] ?? [];
    $reviewShift = false;
    foreach ($entries as $entry) {
        $new = json_decode((string)($entry['new_value_json'] ?? ''), true);
        $old = json_decode((string)($entry['old_value_json'] ?? ''), true);
        if (is_array($new) && array_key_exists('next_review_date', $new)) $reviewShift = true;
        if (is_array($old) && array_key_exists('next_review_date', $old)) $reviewShift = true;
    }
    $t->ok('afgeleide reviewdatumverschuiving staat in de audittrail', $reviewShift);

    // ---------- Dossierteam: handler_id/reviewer_id -> team (camelCase) ----------
    // Gebruikt de vaste seed-accounts uit de setup: 1 = admin, 2 = medewerker.
    [, $ti] = $freshDossier(8);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $ti);
    $d = $r['json']['data'] ?? [];
    // Bij aanmaak is de ingelogde gebruiker automatisch de behandelaar.
    $t->eq('nieuw dossier krijgt de aanmaker als handler_id', $d['handler_id'] ?? null, 1);
    $t->eq('nieuw dossier heeft direct een team', $d['team']['handlerId'] ?? null, 1);
    $t->ok('team zonder reviewer heeft geen reviewerId', !array_key_exists('reviewerId', $d['team'] ?? []));

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['handler_id' => 2]);
    $t->eq('PUT handler_id = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $ti);
    $team = $r['json']['data']['team'] ?? null;
    $t->eq('team.handlerId na herverdeling', $team['handlerId'] ?? null, 2);
    $t->ok('team zonder reviewer heeft geen reviewerId', !array_key_exists('reviewerId', $team ?? []));

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['reviewer_id' => 1]);
    $t->eq('PUT reviewer_id = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $ti);
    $team = $r['json']['data']['team'] ?? null;
    $t->eq('team.reviewerId na toewijzing', $team['reviewerId'] ?? null, 1);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['reviewer_id' => 2]);
    $t->eq('reviewer == handler wordt geweigerd', $r['httpCode'], 400);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['handler_id' => null]);
    $t->eq('handler wissen wordt geweigerd', $r['httpCode'], 400);

    // De lijstweergave levert hetzelfde teamcontract.
    $r = $admin->request('GET', '/api/wwft.php?action=list&page_size=200');
    $listTeam = null;
    foreach (($r['json']['data']['data'] ?? []) as $row) {
        if ((int)($row['id'] ?? 0) === $ti) { $listTeam = $row['team'] ?? null; break; }
    }
    $t->eq('lijst levert team.handlerId', $listTeam['handlerId'] ?? null, 2);

    // ---------- Risicofactoren: canonical tabel i.p.v. alleen legacy JSON ----------
    [, $ri] = $freshDossier(8);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'risk_factors',
        'dossier_id' => $ri,
        'factors' => [[
            'factorId' => 'RF_PEP', 'category' => 'CUSTOMER', 'code' => 'pep',
            'label' => 'Klant of UBO is een PEP', 'impact' => 'HIGHER',
            'source' => 'SCREENING', 'legalBasis' => 'AMLR Art. 42', 'version' => '1.0',
        ]],
    ]);
    $t->eq('POST risk_factors = 200', $r['httpCode'], 200);
    $t->eq('POST risk_factors meldt 1 factor', $r['json']['data']['count'] ?? null, 1);

    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $ri);
    $rows = $r['json']['data'] ?? [];
    $t->eq('canonical tabel levert 1 factor terug', count($rows), 1);
    $t->eq('risk factor camelCase code', $rows[0]['code'] ?? null, 'pep');
    $t->eq('risk factor camelCase factorId', $rows[0]['factorId'] ?? null, 'RF_PEP');
    $t->eq('risk factor camelCase legalBasis', $rows[0]['legalBasis'] ?? null, 'AMLR Art. 42');
    $t->ok('risk factor heeft geen snake_case leakage', !array_key_exists('factor_id', $rows[0] ?? []));
    $t->eq('assessedBy valt terug op de ingelogde gebruiker', $rows[0]['assessedBy'] ?? null, 1);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $ri);
    $factorAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_risk_factors') continue;
        $factorAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => json_decode((string)($auditRow['new_value_json'] ?? ''), true),
        ];
        break;
    }
    $t->ok('riskfactor-audit-snapshot bestaat', is_array($factorAudit));
    $t->eq('oude risicofactorlijst vastgelegd', $factorAudit['old'] ?? null, []);
    $t->eq('nieuwe risicofactorlijst volledig vastgelegd', count($factorAudit['new'] ?? []), 1);

    // Het endpoint is een volledige vervanger: leegmaken mag geen rest laten.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'risk_factors', 'dossier_id' => $ri, 'factors' => [],
    ]);
    $t->eq('POST lege factors = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $ri);
    $t->eq('canonical tabel is leeg na vervangen', count($r['json']['data'] ?? []), 0);

    // ---------- Inhouds-gate: een dossier mag niet leeg goedgekeurd worden ----------
    // Regressie op de bevinding dat een dossier van aanmaak tot 'goedgekeurd'
    // kon lopen met een lege conclusie, zonder doel van de relatie en zonder
    // enige stapnotitie. De fixture levert de dossierinhoud; hieronder wordt
    // alleen de stapvastlegging en het KvK-nummer zelf beproefd.
    $t->section('Inhouds-gate goedgekeurd');

    // 1. Acht stappen 'gereed' zonder notitie en zonder dossierverwijwijzing.
    [, $cg1] = $freshDossier(0);
    $emptySteps = [];
    for ($n = 1; $n <= 8; $n++) {
        // Alleen een map: die wordt door de UI voorgeselecteerd en telt niet als vastlegging.
        $emptySteps[] = ['step_number' => $n, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT'];
    }
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg1, [
        'steps' => $emptySteps,
        'dossier_status' => 'goedgekeurd',
    ]);
    $t->ok('stappen zonder vastlegging worden geweigerd', ($r['json']['ok'] ?? null) !== true);
    $t->matches(
        'foutmelding benoemt de stappen zonder vastlegging',
        (string)($r['json']['error'] ?? ''),
        '/stappen zonder vastlegging/i'
    );

    // De geweigerde mutatie mag niets hebben weggeschreven: de hele PUT zit in
    // één transactie, dus ook de stapstatus moet ongewijzigd zijn.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $cg1Data = $r['json']['data'] ?? [];
    $t->eq('geweigerde stapmutatie rolt volledig terug (status)', $cg1Data['dossier_status'] ?? null, 'nieuw');
    $stillOpen = 0;
    foreach (($cg1Data['steps'] ?? []) as $cg1Step) {
        if (($cg1Step['status'] ?? '') === 'gereed') $stillOpen++;
    }
    $t->eq('geweigerde stapmutatie rolt volledig terug (stappen open)', $stillOpen, 0);

    // 2. Na de teruggedraaide mutatie meldt de snapshot nog alle stappen als open.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot mist na terugrol alle 8 stappen', count($wf['missing_steps'] ?? []), 8);
    $t->eq('snapshot approval_ready = false na terugrol', $wf['approval_ready'] ?? null, false);

    // 3. Zelfde dossier, nu met dossierverwijzing per stap: dat volstaat.

    $detailedSteps = [];
    for ($n = 1; $n <= 8; $n++) {
        $detailedSteps[] = [
            'step_number' => $n,
            'status' => 'gereed',
            'reference_folder' => 'P0 - WWFT',
            'reference_detail' => "Dossierstuk $n in map T$n",
        ];
    }
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg1, ['steps' => $detailedSteps]);
    $t->eq('stappen met dossierverwijzing worden geaccepteerd', $r['httpCode'], 200);

    // Ook de identificatie moet vaststaan voordat de dossierinhoud volledig is.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $t->eq(
        'snapshot approval_ready = false zonder identificatie',
        $r['json']['data']['workflow']['approval_ready'] ?? null,
        false
    );
    $r = saveIdentityVerification($admin, $cg1);
    $t->status($r, 'identiteit vastgelegd', 200);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = true met inhoud', $wf['approval_ready'] ?? null, true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('volledig dossier = 200 bij goedgekeurd', $r['httpCode'], 200);

    // 4. Ontbrekende dossierinhoud blokkeert goedkeuring, ook zonder open stappen.
    [, $cg2] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg2, [
        'purpose' => '',
        'conclusion' => '',
        'decision' => '',
    ]);
    $t->eq('dossierinhoud leegmaken lukt', $r['httpCode'], 200);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg2, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder dossierinhoud = 400', $r['httpCode'], 400);
    $emptyGateError = (string)($r['json']['error'] ?? '');
    $t->matches('foutmelding noemt het doel van de relatie', $emptyGateError, '/doel en de aard/i');
    $t->matches('foutmelding noemt de conclusie', $emptyGateError, '/conclusie/i');
    $t->matches('foutmelding noemt het besluit', $emptyGateError, '/besluit/i');

    // 5. KvK-nummer is vereist zodra de cliënt als entiteit is vastgelegd.
    [, $cg3] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg3, ['legal_form' => 'bv', 'kvk_number' => '']);
    $t->eq('rechtsvorm zonder KvK-nummer opslaan lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->matches(
        'snapshot blokkeert op het ontbrekende KvK-nummer',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/KvK-nummer/i'
    );
    $t->eq('snapshot approval_ready = false zonder KvK-nummer', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder KvK-nummer = 400', $r['httpCode'], 400);
    $t->matches('foutmelding noemt het KvK-nummer', (string)($r['json']['error'] ?? ''), '/KvK-nummer/i');

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg3, ['kvk_number' => '12345678']);
    $t->eq('KvK-nummer aanvullen lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = true na KvK-nummer', $wf['approval_ready'] ?? null, true);

    // 6. Notities blijven ook na een dossierwijziging verplicht per stap.
    [, $cg4] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg4, [
        'steps' => array_map(
            static fn(int $n): array => ['step_number' => $n, 'status' => 'gereed', 'notes' => ''],
            range(1, 8)
        ),
    ]);
    $t->eq('stapnotities leegmaken lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg4);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->matches(
        'snapshot blokkeert op lege stapnotities',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/stappen zonder vastlegging/i'
    );
    $t->eq('snapshot approval_ready = false bij lege stapnotities', $wf['approval_ready'] ?? null, false);

    // ---------- Identificatie en verificatie (P1-02) ----------
    // Sinds migratie 052 is identificatie een harde voorwaarde voor
    // goedkeuring. Deze tests bewijzen dat de server de gegevens
    // canonicaliseert, actorvelden server-side beheert en de gate consistent
    // met de snapshot toepast.
    $t->section('Identificatie en verificatie (P1-02)');

    [, $id1] = $freshDossier(8);
    // De fixture bevat standaard al een identificatie; leeg die om de gate zelf
    // te kunnen toetsen.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [],
    ]);
    $t->status($r, 'identificatie legen', 200);

    // Zonder identificatie is een volledig dossier niet goedkeurbaar.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $id1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot blokkeert zonder identificatie', $wf['approval_ready'] ?? null, false);
    $t->matches(
        'snapshot benoemt de ontbrekende identificatie',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/identificatie/i'
    );
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $id1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder identificatie -> 400', $r['httpCode'], 400);

    // Een lege lijst is toegestaan om vast te leggen, maar maakt niet
    // goedkeurbaar.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [],
    ]);
    $t->status($r, 'lege personenlijst opslaan lukt', 200);

    // Twee personen in één keer: de endpoint vervangt de hele lijst.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [
            [
                'role' => 'REPRESENTATIVE',
                'fullName' => 'De Vries, P.',
                'documentType' => 'ID_CARD',
                'documentNumber' => 'ID1234567',
                'documentIssueDate' => '2024-03-01',
                'documentValidUntil' => '2032-03-01',
                'identifiedAt' => '2026-03-01',
                'verificationMethod' => 'DOCUMENT',
                'birthDate' => '1980-02-03',
                'birthPlace' => 'Rotterdam',
                'gender' => 'M',
                'nationality' => 'NEDERLANDSCHE',
                'addressLine' => 'Dorpsstraat 1',
                'postalCode' => '3011AA',
                'city' => 'Rotterdam',
                'phoneFixed' => '0101234567',
                'phoneMobile' => '0612345678',
                'email' => 'p.dvries@example.nl',
                'evidenceReference' => 'Scan 001',
            ],
            [
                'role' => 'CLIENT',
                'fullName' => 'Bakker, J.',
                'documentType' => 'PASSPORT',
                'documentNumber' => 'NXT7654321',
                'documentIssueDate' => '2024-04-01',
                'documentValidUntil' => '2032-04-01',
                'identifiedAt' => '2026-03-01',
                'verificationMethod' => 'DOCUMENT',
            ],
        ],
    ]);
    $t->status($r, 'twee personen in één keer opslaan', 200);

    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id1);
    $persons = $r['json']['data'] ?? [];
    $t->eq('twee personen opgeslagen', count($persons), 2);

    $rep = null;
    foreach ($persons as $p) {
        if (($p['role'] ?? '') === 'REPRESENTATIVE') $rep = $p;
    }
    $t->ok('vertegenwoordiger teruggegeven', is_array($rep));
    $t->eq('volledige naam bewaard', $rep['fullName'] ?? null, 'De Vries, P.');
    $t->eq('geboortedatum bewaard', $rep['birthDate'] ?? null, '1980-02-03');
    $t->eq('geslacht bewaard', $rep['gender'] ?? null, 'M');
    $t->eq('adres bewaard', $rep['addressLine'] ?? null, 'Dorpsstraat 1');
    $t->eq('e-mail bewaard', $rep['email'] ?? null, 'p.dvries@example.nl');
    $t->eq('bewijsverwijzing bewaard', $rep['evidenceReference'] ?? null, 'Scan 001');
    $t->eq('bronformulier vastgelegd', $rep['sourceForm'] ?? null, 'P1-02');
    $t->eq('bronversie vastgelegd', $rep['sourceFormVersion'] ?? null, '1 februari 2022');
    $t->eq('niet-verlopen bewijs gemarkeerd', $rep['documentExpired'] ?? null, false);
    $t->eq('BSN wordt niet opgeslagen', array_key_exists('bsn', $rep ?? []), false);

    // Een client die het bronformulier wil overschrijven wordt genegeerd.
    $actorBefore = (int)($rep['identifiedBy'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [array_merge($rep, [
            'sourceForm' => 'VREEMD-01',
            'sourceFormVersion' => '9.9',
            'identifiedBy' => 0,
        ])],
    ]);
    $t->status($r, 'overschrijven bronformulier wordt geaccepteerd', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id1);
    $rep = null;
    foreach (($r['json']['data'] ?? []) as $p) {
        if (($p['role'] ?? '') === 'REPRESENTATIVE') $rep = $p;
    }
    $t->eq('client kan bronformulier niet wijzigen', $rep['sourceForm'] ?? null, 'P1-02');
    $t->eq('client kan bronversie niet wijzigen', $rep['sourceFormVersion'] ?? null, '1 februari 2022');
    $t->eq('client kan identified_by niet wijzigen', (int)($rep['identifiedBy'] ?? 0), $actorBefore);
    // De client mag identifiedBy niet kiezen: de server wijst de beheerder toe.
    $t->ok('identified_by server-side gezet', ((int)($rep['identifiedBy'] ?? 0)) > 0);
    $clientKey = null;
    foreach ($persons as $p) {
        if (($p['role'] ?? '') === 'CLIENT') $clientKey = $p['personKey'] ?? null;
    }
    $t->ok('server wijst person_key toe', is_string($clientKey) && $clientKey !== '');

    // herschrijven met dezelfde person_key behoudt degene die geïdentificeerd heeft.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [
            array_merge($rep, ['personKey' => $rep['personKey'], 'identifiedBy' => 999999]),
            [
                'personKey' => $clientKey,
                'role' => 'CLIENT',
                'fullName' => 'Bakker, Jeroen',
                'documentType' => 'PASSPORT',
                'documentNumber' => 'NXT7654321',
                'documentIssueDate' => '2024-04-01',
                'documentValidUntil' => '2032-04-01',
                'identifiedAt' => '2026-03-01',
            ],
        ],
    ]);
    $t->status($r, 'lijst herschrijven lukt', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id1);
    $after = $r['json']['data'] ?? [];
    $t->eq('personen blijven behouden bij herschrijven', count($after), 2);
    // De server sorteert op rol, niet op de volgorde waarin de client ze stuurt.
    $byRole = [];
    foreach ($after as $p) $byRole[$p['role']] = $p;
    $t->eq(
        'clientwijziging overschrijft identified_by niet',
        (int)($byRole['CLIENT']['identifiedBy'] ?? 0),
        (int)($rep['identifiedBy'] ?? 0)
    );
    $t->eq('naamwijziging opgeslagen', $byRole['CLIENT']['fullName'] ?? null, 'Bakker, Jeroen');

    // Nu is het dossier goedkeurbaar.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $id1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = true met identificatie', $wf['approval_ready'] ?? null, true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $id1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met identificatie -> 200', $r['httpCode'], 200);

    // Validatie: verplichte velden.
    [, $id2] = $freshDossier(8);
    $base = [
        'role' => 'CLIENT',
        'fullName' => 'Smit, A.',
        'documentType' => 'PASSPORT',
        'documentNumber' => 'NXT9999999',
        'documentIssueDate' => '2024-06-01',
        'documentValidUntil' => '2034-06-01',
        'identifiedAt' => '2026-06-01',
    ];
    foreach (['role', 'fullName', 'documentType', 'documentNumber'] as $field) {
        $person = $base;
        unset($person[$field]);
        $r = $admin->request('POST', '/api/wwft.php', [
            'action' => 'identity_verifications',
            'dossier_id' => $id2,
            'persons' => [$person],
        ]);
        $t->eq("ontbrekend $field -> 400", $r['httpCode'], 400);
    }

    // Ongeldige enums.
    foreach (['role' => 'ADMIN', 'documentType' => 'RIJBEWIJS', 'gender' => 'X'] as $field => $value) {
        $person = array_merge($base, [$field => $value]);
        $r = $admin->request('POST', '/api/wwft.php', [
            'action' => 'identity_verifications',
            'dossier_id' => $id2,
            'persons' => [$person],
        ]);
        $t->eq("ongeldige $field -> 400", $r['httpCode'], 400);
    }

    // Ongeldige data.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id2,
        'persons' => [array_merge($base, ['identifiedAt' => '01-06-2026'])],
    ]);
    $t->eq('ongeldig datumformaat -> 400', $r['httpCode'], 400);

    // Een bewijs dat op de identificatiedatum al verlopen was, is onlogisch.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id2,
        'persons' => [array_merge($base, [
            'identifiedAt' => '2026-01-01',
            'documentValidUntil' => '2025-01-01',
        ])],
    ]);
    $t->eq('bewijs al verlopen bij identificatie -> 400', $r['httpCode'], 400);

    // Een geweigerde lijst mag de bestaande vastlegging niet raken.
    $r = saveIdentityVerification($admin, $id2, ['role' => 'CONTACT', 'fullName' => 'Visser, K.']);
    $t->status($r, 'geldige persoon opslaan', 200);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id2,
        'persons' => [array_merge($base, ['documentNumber' => ''])],
    ]);
    $t->eq('lege documentnummer -> 400', $r['httpCode'], 400);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id2);
    $t->eq('geweigerde lijst wijzigt niets', count($r['json']['data'] ?? []), 1);
    $t->eq('oude persoon intact', $r['json']['data'][0]['fullName'] ?? null, 'Visser, K.');

    // Een nu-verlopen bewijs blokkeert de goedkeuring met een eigen reden.
    [, $id3] = $freshDossier(8);
    $r = saveIdentityVerification($admin, $id3, [
        'documentValidUntil' => '2025-01-01',
        'identifiedAt' => '2025-01-01',
    ]);
    $t->status($r, 'verlopen persoon opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id3);
    $t->eq('verlopen bewijs gemarkeerd', $r['json']['data'][0]['documentExpired'] ?? null, true);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $id3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('verlopen bewijs blokkeert goedkeuring', $wf['approval_ready'] ?? null, false);
    $t->matches(
        'snapshot benoemt het verlopen bewijs',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/verlopen/i'
    );
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $id3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met verlopen bewijs -> 400', $r['httpCode'], 400);

    // De lijst is vervangend: verwijderen van alle personen werkt.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id3,
        'persons' => [],
    ]);
    $t->status($r, 'personen verwijderen lukt', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id3);
    $t->eq('lijst leeg na verwijderen', count($r['json']['data'] ?? []), 0);

    // ---------- Toepasselijke onderzoeksstappen per cliëntcategorie ----------
    // Wwft/AMLR-cliëntenonderzoek: de server leidt uit de cliëntgegevens af welke
    // stappen van toepassing zijn. Particulieren en eenmanszaken zijn natuurlijke
    // personen: de structuurstappen (KvK, Organogram, Tekenbevoegden, UBO)
    // vervallen dan en de goedkeuringsgate eist alleen de toepasselijke stappen.

    $t->section('WWFT/AMLR - Toepasselijke stappen per categorie');

    // 1. Onbekend type (geen duidelijk natuurlijke-persoon-kenmerk) ->
    //    conservatief het volledige 8-stappenonderzoek.
    [, $catOrgId] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catOrgId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('onbekend type -> categorie rechtspersoon', $wf['client_category'] ?? null, 'rechtspersoon');
    $t->eq('onbekend type -> alle stappen van toepassing', $wf['applicable_steps'] ?? null, [1, 2, 3, 4, 5, 6, 7, 8]);
    $t->eq('onbekend type -> alle stappen open', count($wf['missing_steps'] ?? []), 8);

    // 2. Particulier (type=person, geen rechtsvorm) -> alleen kernstappen 5-8.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT Particulier $stamp",
        'client_number' => 'PP-' . substr($stamp, -12),
        'birthdate' => '1991-07-07',
        'force' => true,
    ]);
    $t->ok('particuliere testklant aanmaken', ($r['json']['ok'] ?? null) === true);
    $catPersonClientId = (int)($r['json']['data']['id'] ?? 0);
    $setType = $integrationPdo->prepare('UPDATE clients SET type = ? WHERE id = ?');
    $setType->execute(['person', $catPersonClientId]);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $catPersonClientId]);
    $catPersonId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catPersonId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('particulier -> categorie particulier', $wf['client_category'] ?? null, 'particulier');
    $t->eq('particulier -> kernstappen 5-8 van toepassing', $wf['applicable_steps'] ?? null, [5, 6, 7, 8]);
    $t->eq('particulier -> alleen kernstappen open', $wf['missing_steps'] ?? null, [5, 6, 7, 8]);
    // De gate negeert niet-toepasselijke stappen: stap 1 gereed zetten telt niet.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catPersonId, [
        'dossier_status' => 'goedgekeurd',
        'steps' => [['step_number' => 1, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => 'Niet-toepasselijke stap afgerond.']],
    ]);
    $t->eq('particulier goedgekeurd met alleen stap 1 -> 400', $r['httpCode'], 400);
    $t->matches('foutmelding noemt de open kernstappen', (string)($r['json']['error'] ?? ''), '/5, 6, 7, 8/');
    // Een particulier kan goedkeuren met alleen 5-8 + inhoud + identificatie.
    $coreSteps = [];
    foreach ([5, 6, 7, 8] as $n) {
        $coreSteps[] = ['step_number' => $n, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => "Kernstap $n afgerond (particulier integratietest)."];
    }
    saveIdentityVerification($admin, $catPersonId);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catPersonId, [
        'steps' => $coreSteps,
        'purpose' => 'Integratietest particulier: aangifte inkomstenbelasting.',
        'conclusion' => 'Integratietest particulier: geen verhoogd risico.',
        'decision' => 'Integratietest particulier: relatie aangegaan.',
    ]);
    $t->status($r, 'kernstappen particulier gereed zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catPersonId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('particulier goedkeurbaar zonder structuurstappen', $wf['approval_ready'] ?? null, true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catPersonId, ['dossier_status' => 'goedgekeurd']);
    $t->eq('particulier goedgekeurd -> 200', $r['httpCode'], 200);

    // 3. Eenmanszaak -> KvK-controle (stap 1) plus kernstappen 5-8.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT EZ Client $stamp",
        'client_number' => 'EM-' . substr($stamp, -12),
        'birthdate' => '1992-08-08',
        'legal_form' => 'eenmanszaak',
        'force' => true,
    ]);
    $t->ok('eenmanszaak testklant aanmaken', ($r['json']['ok'] ?? null) === true);
    $catEzClientId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $catEzClientId,
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'eenmanszaak dossier aanmaken', 200);
    $catEzId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catEzId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('eenmanszaak -> categorie eenmanszaak', $wf['client_category'] ?? null, 'eenmanszaak');
    $t->eq('eenmanszaak -> stap 1 + kernstappen van toepassing', $wf['applicable_steps'] ?? null, [1, 5, 6, 7, 8]);
    $t->eq('eenmanszaak -> stap 1 en kernstappen open', $wf['missing_steps'] ?? null, [1, 5, 6, 7, 8]);
    // Kernstappen zonder KvK-controle zijn onvoldoende.
    saveIdentityVerification($admin, $catEzId);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catEzId, [
        'steps' => $coreSteps,
        'purpose' => 'Integratietest eenmanszaak.',
        'conclusion' => 'Integratietest eenmanszaak: laag risico.',
        'decision' => 'Integratietest eenmanszaak: relatie aangegaan.',
    ]);
    $t->status($r, 'eenmanszaak kernstappen gereed zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catEzId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('eenmanszaak niet goedkeurbaar zonder KvK-stap', $wf['approval_ready'] ?? null, false);
    $t->matches('KvK-stap wordt genoemd als nog open', json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE), '/nog open: 1/');
    // Stap 1 gereed zetten; omdat een rechtsvorm is ingesteld is ook een KvK-nummer
    // vereist om het dossier goed te kunnen keuren.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catEzId, [
        'steps' => array_merge(
            [['step_number' => 1, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => 'KvK-controle eenmanszaak afgerond.']],
            $coreSteps
        ),
        'kvk_number' => '12345678',
    ]);
    $t->status($r, 'eenmanszaak volledig gereed zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catEzId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('eenmanszaak goedkeurbaar met KvK-stap', $wf['approval_ready'] ?? null, true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catEzId, ['dossier_status' => 'goedgekeurd']);
    $t->eq('eenmanszaak goedgekeurd -> 200', $r['httpCode'], 200);

    // ---------- Bewaartermijn (F7) ----------

    $t->section('Bewaartermijn (F7)');

    // De termijn is een kantoorbrede instelling; het overzicht is beheerder-only
    // omdat het kantoorbrede dossierdata toont.
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 office_compliance levert retentionYears', $r['json']['data']['retentionYears'] ?? null, 5);
    $t->status(
        $f5Worker->request('GET', '/api/wwft.php?action=retention_overview'),
        'F7 medewerker mag retention_overview niet lezen -> 403',
        403
    );
    $t->status(
        $admin->request('GET', '/api/wwft.php?action=retention_overview'),
        'F7 beheerder mag retention_overview lezen',
        200
    );

    // Zonder levenscyclusdatum is de bewaartermijn nog niet gestart: de relatie
    // bestaat immers nog. De dossierstatus zegt hier niets over.
    [, $f7d1] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d1);
    $ret = $r['json']['data']['workflow']['retention'] ?? null;
    $t->ok('F7 snapshot bevat retention', is_array($ret));
    $t->eq('F7 snapshot retention.policy_years = 5', $ret['policy_years'] ?? null, 5);
    $t->eq('F7 zonder einddatum: eligible = false', $ret['eligible'] ?? null, false);
    $t->eq('F7 zonder einddatum: retention_until = null', array_key_exists('retention_until', $ret) ? $ret['retention_until'] : 'ontbreekt', null);
    $t->eq('F7 zonder einddatum: base_date = null', array_key_exists('base_date', $ret) ? $ret['base_date'] : 'ontbreekt', null);
    $t->eq('F7 zonder einddatum: overdue = false', $ret['overdue'] ?? null, false);
    $t->eq('F7 zonder einddatum: days_remaining = null', array_key_exists('days_remaining', $ret) ? $ret['days_remaining'] : 'ontbreekt', null);

    // Beëindigde relatie: termijn = einddatum + termijnjaren, en verstreken.
    [, $f7d2] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f7d2, ['relationship_ended_at' => '2015-06-15']);
    $t->eq('F7 relationship_ended_at opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d2);
    $ret = $r['json']['data']['workflow']['retention'] ?? [];
    $t->eq('F7 einddatum: eligible = true', $ret['eligible'] ?? null, true);
    $t->eq('F7 einddatum: basis = relationship_ended_at', $ret['basis'] ?? null, 'relationship_ended_at');
    $t->eq('F7 einddatum: base_date', $ret['base_date'] ?? null, '2015-06-15');
    $t->eq('F7 einddatum: retention_until = einddatum + 5 jaar', $ret['retention_until'] ?? null, '2020-06-15');
    $t->eq('F7 einddatum 2015: overdue = true', $ret['overdue'] ?? null, true);
    $t->ok('F7 einddatum 2015: days_remaining is negatief', ($ret['days_remaining'] ?? 0) < 0);

    // Geweigerde relatie als basis, met een toekomstige datum zodat de
    // verwachting niet van de klokdatum van de testafloop afhangt.
    [, $f7d3] = $freshDossier(0);
    $f7Base = date('Y-m-d', strtotime('+2 years'));
    $f7ExpectedUntil = date('Y-m-d', strtotime('+7 years'));
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f7d3, ['relationship_refused_at' => $f7Base]);
    $t->eq('F7 relationship_refused_at opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d3);
    $ret = $r['json']['data']['workflow']['retention'] ?? [];
    $t->eq('F7 weigering: basis = relationship_refused_at', $ret['basis'] ?? null, 'relationship_refused_at');
    $t->eq('F7 weigering: retention_until = weigering + 5 jaar', $ret['retention_until'] ?? null, $f7ExpectedUntil);
    $t->eq('F7 weigering: overdue = false', $ret['overdue'] ?? null, false);
    $t->ok('F7 weigering: days_remaining positief', ($ret['days_remaining'] ?? -1) > 0);

    // Overzicht: dezelfde berekening, dossierbreed, met de verstreekte termijn
    // vooraan. Read-only: er wordt niets verwijderd.
    $r = $admin->request('GET', '/api/wwft.php?action=retention_overview');
    $overview = $r['json']['data'] ?? [];
    $t->eq('F7 overview policy_years', $overview['policy_years'] ?? null, 5);
    $t->ok('F7 overview bevat een dossierlijst', is_array($overview['dossiers'] ?? null));
    $t->eq('F7 overview total komt overeen met de lijst', count($overview['dossiers'] ?? []), (int)($overview['total'] ?? -1));
    $rows = [];
    foreach (($overview['dossiers'] ?? []) as $row) {
        $rows[(int)$row['dossier_id']] = $row;
    }
    $t->eq('F7 overview: verstreekte dossier in de lijst', $rows[$f7d2]['overdue'] ?? null, true);
    $t->eq('F7 overview: retention_until per dossier', $rows[$f7d2]['retention_until'] ?? null, '2020-06-15');
    $t->eq('F7 overview: weigering niet overdue', $rows[$f7d3]['overdue'] ?? null, false);
    $t->eq('F7 overview: dossier zonder einddatum niet eligible', $rows[$f7d1]['eligible'] ?? null, false);
    $t->eq('F7 overview: dossier zonder einddatum heeft geen termijn', array_key_exists('retention_until', $rows[$f7d1] ?? []) ? $rows[$f7d1]['retention_until'] : 'ontbreekt', null);
    $t->ok('F7 overview: minstens één verstreekte termijn', ($overview['overdue'] ?? 0) >= 1);
    $t->eq('F7 overview zet verstreekte termijnen vooraan', $overview['dossiers'][0]['overdue'] ?? null, true);

    // Het overziet verwijdert niets: het dossier met de verstreken termijn
    // bestaat nog, inclusief de vastgelegde einddatum.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d2);
    $t->eq('F7 dossier met verstreken termijn bestaat nog', $r['httpCode'], 200);
    $t->eq('F7 einddatum blijft staan na het raadplegen van het overzicht', $r['json']['data']['relationship_ended_at'] ?? null, '2015-06-15');

    // De termijn is instelbaar en geldt voor alle dossiers.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => true,
        'defaultReviewerId' => null,
        'retentionYears' => 7,
    ]);
    $t->eq('F7 retentionYears opslaan lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 opgeslagen retentionYears = 7', $r['json']['data']['retentionYears'] ?? null, 7);
    $t->eq('F7 opslaan bewaart de tweede-review-instelling', $r['json']['data']['requireSecondReviewForHigh'] ?? null, true);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d2);
    $t->eq(
        'F7 termijn volgt de instelling (7 jaar)',
        $r['json']['data']['workflow']['retention']['retention_until'] ?? null,
        '2022-06-15'
    );
    $r = $admin->request('GET', '/api/wwft.php?action=retention_overview');
    $t->eq('F7 overview volgt de instelling', $r['json']['data']['policy_years'] ?? null, 7);

    // Ongeldige termijnen worden geweigerd en laten de instelling ongemoeid.
    foreach ([0, 51, 'abc', 5.5] as $bad) {
        $r = $admin->request('POST', '/api/wwft.php', [
            'action' => 'office_compliance',
            'requireSecondReviewForHigh' => true,
            'retentionYears' => $bad,
        ]);
        $t->eq('F7 retentionYears ' . var_export($bad, true) . ' geweigerd', $r['httpCode'], 400);
    }
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 instelling blijft 7 na geweigerde waarden', $r['json']['data']['retentionYears'] ?? null, 7);

    // Alleen beheerder bepaalt de termijn.
    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'retentionYears' => 9,
    ]);
    $t->status($r, 'F7 medewerker mag de bewaartermijn niet wijzigen -> 403', 403);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 termijn ongewijzigd na geweigerde wijziging', $r['json']['data']['retentionYears'] ?? null, 7);

    // Terugzetten zodat de suite idempotent blijft.
    $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'defaultReviewerId' => null,
        'retentionYears' => 5,
    ]);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 instelling teruggezet op 5 jaar', $r['json']['data']['retentionYears'] ?? null, 5);

    // ---------- Uitloggen ----------

    $r = $admin->request('POST', '/api/logout.php', null, false);
    $t->ok('logout ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/me.php');
    $t->ok('na logout niet meer ingelogd', ($r['json']['ok'] ?? null) === false);

    return $t->summary();
}

// ---------------------------------------------------------------- main

$baseUrl = $argv[1] ?? getenv('API_BASE_URL') ?: DEFAULT_BASE_URL;
exit(runTests(rtrim($baseUrl, '/')));
