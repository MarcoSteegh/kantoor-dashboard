<?php
declare(strict_types=1);

/**
 * scripts/api-integration-lib.php
 *
 * Infrastructuur voor de HTTP-integratietests: de HTTP-client, de testrunner
 * met de assertions, de gedeelde context tussen de secties en de helpers die
 * meerdere secties gebruiken. De tests zelf staan in de
 * api-integration-sections-*.php; de volgorde wordt bepaald in
 * scripts/api-integration.php.
 *
 * Let op: dit bestand hoort bij het testscript en wordt niet zelfstandig
 * uitgevoerd.
 */

error_reporting(E_ALL);

const DEFAULT_BASE_URL = 'http://127.0.0.1:8080';

// Vast TOTP-testgeheim voor de testbeheerder (zie api-integration-setup.php).
// Must match TEST_TOTP_SECRET in scripts/api-integration-setup.php en e2e/totp.ts.
const TEST_TOTP_SECRET = 'KANTOOR2FATESTSEEDABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

require_once __DIR__ . '/../api/totp.php';
require_once __DIR__ . '/../vendor/autoload.php';

use PhpOffice\PhpWord\IOFactory as WordIOFactory;

/**
 * Waarden die tussen de testsecties doorgegeven moeten worden. Elke sectie
 * bindt ze met {@see TestContext::bind()} naar lokale variabelen met hun
 * oorspronkelijke naam en schrijft ze aan het einde terug, zodat de secties
 * in een vastvolgorde kunnen draaien zonder onderlinge koppeling.
 */
final class TestContext
{
    public ?ApiClient $admin = null;
    public ?ApiClient $anon = null;
    public mixed $auditRow = null;
    public ?string $baseUrl = null;
    public mixed $c = null;
    public mixed $cddFailure = null;
    public mixed $d = null;
    public mixed $deadline = null;
    public mixed $e = null;
    public mixed $f5Worker = null;
    public mixed $freshDossier = null;
    public mixed $healthWorker = null;
    public mixed $healthWorkerName = null;
    public ?PDO $integrationPdo = null;
    public mixed $m = null;
    public mixed $n = null;
    public mixed $openSteps = null;
    public mixed $r = null;
    public mixed $row = null;
    public mixed $rows = null;
    public ?string $stamp = null;
    public ?TestRunner $t = null;
    public mixed $u = null;
    public mixed $wf = null;
    public ?ApiClient $worker = null;

    /** @return array<string, mixed> */
    public function bind(): array
    {
        return get_object_vars($this);
    }

    /** @param array<string, mixed> $locals */
    public function absorb(array $locals): void
    {
        foreach (array_keys(get_object_vars($this)) as $field) {
            if (array_key_exists($field, $locals)) {
                $this->$field = $locals[$field];
            }
        }
    }
}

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

