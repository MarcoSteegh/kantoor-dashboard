<?php
declare(strict_types=1);

/**
 * scripts/load-concurrency.php
 *
 * Gelijktijdigheidsproef: logt N gebruikers in en vuurt daarna per gebruiker
 * een bundel typische requests GELIJKTIJDIG af (curl_multi). Bewijst dat de app
 * niet vastloopt bij N gelijktijdig ingelogde gebruikers: elke request moet
 * HTTP 200 + ok:true teruggeven.
 *
 * Let op: de standaard `php -S`-server is single-threaded en serialiseert
 * alles; draai de server met workers voor een echte proef:
 *   PHP_CLI_SERVER_WORKERS=10 php -S 127.0.0.1:8080
 *
 * Gebruik (alleen CLI; draait tegen Apache/dev tenzij KANTOOR_ENV_FILE anders wijst):
 *   php scripts/load-concurrency.php [--users=10] [--base=http://127.0.0.1/kantoor-dashboard]
 *   php scripts/load-concurrency.php --cleanup [--base=...]  (ruimt LoadUser- en Loadtaak-rijen op)
 *
 * Geen admin-inlog nodig: medewerkers worden direct met bcrypt-hash aangemaakt
 * en enrollen tijdens de eerste login in 2FA.
 * Exit-code 0 = alles geslaagd, 1 = fout/timeout.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Alleen via de commandoregel bruikbaar.');
}

$args = $_SERVER['argv'] ?? [];
$options = ['users' => 10, 'base' => 'http://127.0.0.1/kantoor-dashboard', 'cleanup' => false];
foreach (array_slice($args, 1) as $arg) {
    if (str_starts_with($arg, '--users=')) { $options['users'] = max(1, (int)substr($arg, 8)); continue; }
    if (str_starts_with($arg, '--base=')) { $options['base'] = rtrim(substr($arg, 7), '/'); continue; }
    if ($arg === '--cleanup') { $options['cleanup'] = true; continue; }
    fwrite(STDERR, "Onbekende optie: $arg\nGebruik: php scripts/load-concurrency.php [--users=10] [--base=http://127.0.0.1/kantoor-dashboard] [--cleanup]\n");
    exit(1);
}
if (!function_exists('curl_init')) {
    fwrite(STDERR, "curl-extensie ontbreekt.\n");
    exit(1);
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/totp.php';

$failures = 0;
function check(string $name, bool $condition, string $detail = ''): void {
    global $failures;
    if ($condition) {
        echo "  [OK]   $name\n";
        return;
    }
    $failures++;
    echo "  [FAIL] $name" . ($detail !== '' ? " - $detail" : '') . "\n";
}

/** Eén HTTP-request met eigen cookie-jar (eigen sessie). */
function httpRequest(string $base, string $method, string $path, ?array $body, string $jar, string $csrf = ''): array {
    $ch = curl_init($base . $path);
    $headers = ['Accept: application/json'];
    $options = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_COOKIEFILE => $jar,
        CURLOPT_COOKIEJAR => $jar,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_HTTPHEADER => $headers,
    ];
    if ($body !== null) {
        $options[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $headers[] = 'Content-Type: application/json';
    }
    if ($csrf !== '' && !in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        $headers[] = 'X-CSRF-Token: ' . $csrf;
    }
    $options[CURLOPT_HTTPHEADER] = $headers;
    curl_setopt_array($ch, $options);
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    $decoded = is_string($raw) ? json_decode($raw, true) : null;
    return ['code' => $code, 'json' => is_array($decoded) ? $decoded : [], 'raw' => (string)$raw];
}

$base = $options['base'];
$stamp = date('YmdHis');

if ($options['cleanup']) {
    // Opruimen van eerdere runs: eigen testrijen verwijderen (taken eerst
    // vanwege de FK, daarna gebruikers; achtergebleven taken worden SET NULL).
    require_once __DIR__ . '/../api/config.php';
    require_once __DIR__ . '/../api/db.php';
    try {
        $pdo = db();
    } catch (PDOException $e) {
        fwrite(STDERR, 'DB-connectie mislukt: ' . $e->getMessage() . "\n");
        exit(1);
    }
    $tasks = $pdo->exec("DELETE FROM tasks WHERE title LIKE 'Loadtaak %'");
    $users = $pdo->exec("DELETE FROM users WHERE name LIKE 'LoadUser%'");
    echo "Opruimen: $tasks taak/taken en $users gebruiker(s) verwijderd.\n";
    exit(0);
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/db.php';
try {
    $pdo = db();
} catch (PDOException $e) {
    fwrite(STDERR, 'DB-connectie mislukt: ' . $e->getMessage() . "\n");
    exit(1);
}
echo "== Gelijktijdigheid: {$options['users']} gebruikers op $base ==\n";

// --- Setup: N medewerkers direct aanmaken (bcrypt, bekend wachtwoord).
// Elke medewerker enrollt tijdens de eerste login in 2FA.
$users = [];
$insertStmt = $pdo->prepare("INSERT INTO users (name, password_hash, role) VALUES (?, ?, 'medewerker')");
for ($i = 1; $i <= $options['users']; $i++) {
    $name = "LoadUser$stamp-$i";
    $insertStmt->execute([$name, password_hash('Wachtwoord123!', PASSWORD_BCRYPT)]);
    $jar = tempnam(sys_get_temp_dir(), 'load-user');
    $login = httpRequest($base, 'POST', '/api/login.php', ['name' => $name, 'password' => 'Wachtwoord123!'], $jar);
    if (($login['json']['mfaRequired'] ?? null) === true) {
        $login = httpRequest($base, 'POST', '/api/login.php', [
            'action' => 'mfa',
            'mfaToken' => (string)($login['json']['mfaToken'] ?? ''),
            'code' => totpCurrentCode((string)($login['json']['secret'] ?? '')),
        ], $jar);
    }
    if (($login['json']['ok'] ?? null) !== true) {
        fwrite(STDERR, "Medewerker $name inloggen mislukt: " . substr($login['raw'], 0, 200) . "\n");
        exit(1);
    }
    $users[] = ['name' => $name, 'jar' => $jar, 'csrf' => (string)($login['json']['user']['csrf_token'] ?? '')];
}
echo count($users) . " medewerkers aangemaakt en ingelogd.\n";

// --- Parallelle fase: per gebruiker een bundel typische requests tegelijk ---
$batch = [];
foreach ($users as $u) {
    $batch[] = [$u, 'GET', '/api/tasks.php?page=1&limit=5', null];
    $batch[] = [$u, 'GET', '/api/me.php', null];
    $batch[] = [$u, 'GET', '/api/news.php', null];
    $batch[] = [$u, 'POST', '/api/tasks.php', [
        'title' => "Loadtaak {$u['name']}",
        'status' => 'In voorbereiding',
        'deadline' => date('Y-m-d', strtotime('+7 days')),
    ]];
}
echo count($batch) . " requests tegelijk afvuren...\n";
$start = microtime(true);
$mh = curl_multi_init();
$handles = [];
foreach ($batch as [$u, $method, $path, $body]) {
    $ch = curl_init($base . $path);
    $headers = ['Accept: application/json', 'Content-Type: application/json'];
    if ($u['csrf'] !== '' && $method !== 'GET') $headers[] = 'X-CSRF-Token: ' . $u['csrf'];
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_COOKIEFILE => $u['jar'],
        CURLOPT_COOKIEJAR => $u['jar'],
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_HTTPHEADER => $headers,
    ]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    curl_multi_add_handle($mh, $ch);
    $handles[] = ['handle' => $ch, 'user' => $u['name'], 'path' => $path];
}
do {
    $status = curl_multi_exec($mh, $active);
    if ($active) curl_multi_select($mh, 1.0);
} while ($active && $status === CURLM_OK);

$slowest = 0.0;
$codes = [];
foreach ($handles as $h) {
    $raw = curl_multi_getcontent($h['handle']);
    $info = curl_getinfo($h['handle']);
    $code = (int)($info['http_code'] ?? 0);
    $time = (float)($info['total_time'] ?? 0);
    $slowest = max($slowest, $time);
    $codes[$code] = ($codes[$code] ?? 0) + 1;
    $decoded = is_string($raw) ? json_decode($raw, true) : null;
    $ok = $code === 200 && is_array($decoded) && ($decoded['ok'] ?? null) === true;
    if (!$ok) {
        $failures++;
        echo "  [FAIL] {$h['user']} {$h['path']} — HTTP $code: " . substr((string)$raw, 0, 160) . "\n";
    }
    curl_multi_remove_handle($mh, $h['handle']);
    curl_close($h['handle']);
}
curl_multi_close($mh);
$elapsed = microtime(true) - $start;

echo "\nResultaat: " . count($batch) . ' requests in ' . number_format($elapsed, 2) . 's wall-clock; traagste request ' . number_format($slowest, 2) . "s.\n";
echo 'HTTP-codes: ' . json_encode($codes) . "\n";
check('alle parallelle requests 200 + ok:true', $failures === 0);
check('geen request trager dan 25s (geen lock/hang)', $slowest < 25);

// --- Opruimen: cookie-jars weggooien (testrijen blijven staan tot --cleanup) ---
foreach ($users as $u) {
    @unlink($u['jar']);
}
echo $failures === 0 ? "KLAAR: geen vastloper.\n" : "KLAAR MET FOUTEN.\n";
exit($failures === 0 ? 0 : 1);
