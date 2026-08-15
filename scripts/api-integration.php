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

    /** @return array{status:int, json:array, raw:string} */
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

    public function ok(string $name, bool $condition, string $detail = ''): void {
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
    $t->status($r, 'login met fout wachtwoord', 200);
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

    $r = $admin->request('GET', '/api/clients.php?search=' . urlencode('Integratietest Klant'));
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

    $r = $admin->request('POST', '/api/task-comments.php', ['task_id' => $taskId, 'text' => 'Integratieopmerking']);
    $t->ok('opmerking toevoegen', ($r['json']['ok'] ?? null) === true);
    $commentId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('opmerking id > 0', $commentId > 0);

    $r = $admin->request('GET', '/api/task-comments.php?task_id=' . $taskId);
    $t->ok('opmerkingen ophalen', ($r['json']['ok'] ?? null) === true);
    $t->ok('opmerking in lijst', in_array($commentId, array_column($r['json']['data']['data'] ?? [], 'id'), true));

    $r = $admin->request('DELETE', '/api/task-comments.php?id=' . $commentId);
    $t->ok('opmerking verwijderen', ($r['json']['ok'] ?? null) === true);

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
