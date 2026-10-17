<?php
declare(strict_types=1);
// scripts/security-check.php — productieserver-hardening checklist.
// Controleert lokale config en bestanden (geen DB, geen HTTP-context) en
// eindigt met exit-code 0 (alles ok) of 1 (minimaal één controle gefaald).
// Aanroep: php scripts/security-check.php
// De zuivere logica zit in securityChecks() zodat deze unit-testbaar is.

require_once __DIR__ . '/../api/config.php';

/**
 * @return array<int, array{name:string, ok:bool, severity:string, detail:string}>
 */
function securityChecks(string $projectRoot, array $values): array {
    $root = rtrim(str_replace('\\', '/', $projectRoot), '/');
    $checks = [];

    // 1. PHP-versie
    $checks[] = [
        'name' => 'PHP-versie (minimaal 8.2)',
        'ok' => PHP_VERSION_ID >= 80200,
        'severity' => 'critical',
        'detail' => 'PHP ' . PHP_VERSION,
    ];

    // 2. APP_DEBUG uit
    $debug = filter_var($values['APP_DEBUG'] ?? 'false', FILTER_VALIDATE_BOOLEAN);
    $checks[] = [
        'name' => 'APP_DEBUG uitgeschakeld',
        'ok' => !$debug,
        'severity' => 'critical',
        'detail' => $debug
            ? 'APP_DEBUG=true lekt foutdetails naar de client; zet op false in productie.'
            : 'APP_DEBUG=false',
    ];

    // 3. CREDENTIALS_KEY
    $key = trim((string)($values['CREDENTIALS_KEY'] ?? ''));
    $keyOk = $key !== '' && strlen($key) === 64 && ctype_xdigit($key) && !str_contains($key, 'CHANGE_ME');
    $checks[] = [
        'name' => 'CREDENTIALS_KEY geldig (64 hex-tekens)',
        'ok' => $keyOk,
        'severity' => 'critical',
        'detail' => $keyOk
            ? 'ingesteld'
            : 'ontbreekt, heeft ongeldige lengte of is een placeholder (genereer met: openssl rand -hex 32)',
    ];

    // 4. DB_PASS
    $pass = (string)($values['DB_PASS'] ?? '');
    $passOk = $pass !== '' && !str_contains($pass, 'CHANGE_ME');
    $checks[] = [
        'name' => 'DB_PASS ingesteld (geen placeholder)',
        'ok' => $passOk,
        'severity' => 'warning',
        'detail' => $passOk ? 'ingesteld' : 'nog de standaardwaarde of leeg; gebruik een sterk databasewachtwoord',
    ];

    $htaccess = (string)@file_get_contents($root . '/.htaccess');
    $webconfig = (string)@file_get_contents($root . '/web.config');

    // 5. install.php niet direct bereikbaar
    $installExists = file_exists($root . '/install.php');
    $installBlocked = str_contains($htaccess, '<Files "install.php">')
        || str_contains($webconfig, 'install.php');
    $checks[] = [
        'name' => 'install.php geblokkeerd of hernoemd',
        'ok' => !$installExists || $installBlocked,
        'severity' => 'critical',
        'detail' => !$installExists
            ? 'niet aanwezig (verwijderd of hernoemd)'
            : ($installBlocked
                ? 'aanwezig maar geblokkeerd via .htaccess/web.config'
                : 'aanwezig en niet geblokkeerd — hernoem naar install.php.bak'),
    ];

    // 6. Gevoelige bestanden (.env/.bak/.sql/.log) beschermd
    $htProtected = str_contains($htaccess, '\.env') && str_contains($htaccess, '\.(bak|sql|log)');
    $webProtected = str_contains($webconfig, 'fileExtension')
        && str_contains($webconfig, '.env')
        && str_contains($webconfig, '.bak')
        && str_contains($webconfig, '.sql')
        && str_contains($webconfig, '.log');
    $protected = $htProtected || $webProtected;
    $checks[] = [
        'name' => '.env/.bak/.sql/.log beschermd',
        'ok' => $protected,
        'severity' => 'critical',
        'detail' => $protected
            ? 'geblokkeerd via .htaccess' . ($webProtected ? ' en web.config' : '')
            : 'geen bescherming gevonden (FilesMatch in .htaccess of requestFiltering in web.config)',
    ];

    // 7. Back-ups buiten de webroot
    $backupDir = rtrim(str_replace('\\', '/', (string)($values['BACKUP_DIR'] ?? '')), '/');
    if ($backupDir === '') {
        $backupDir = rtrim(str_replace('\\', '/', dirname($root, 2)), '/') . '/backups';
    }
    $insideWebroot = $backupDir !== '' && ($backupDir === $root || str_starts_with($backupDir . '/', $root . '/'));
    $checks[] = [
        'name' => 'Back-upmap buiten de webroot',
        'ok' => !$insideWebroot,
        'severity' => 'warning',
        'detail' => $insideWebroot
            ? 'back-upmap ligt binnen de webroot (' . $backupDir . '); zet BACKUP_DIR buiten de webroot'
            : 'back-upmap: ' . $backupDir,
    ];

    // 8. Session-cookie flags in auth.php
    $authSource = (string)@file_get_contents($root . '/api/auth.php');
    $cookieFlags = str_contains($authSource, "'httponly' => true")
        && str_contains($authSource, "'samesite' => 'Strict'")
        && str_contains($authSource, 'isSecureRequest()');
    $checks[] = [
        'name' => 'Session-cookie flags (httponly + samesite + secure)',
        'ok' => $cookieFlags,
        'severity' => 'warning',
        'detail' => $cookieFlags
            ? 'httponly + samesite=Strict + secure (incl. reverse proxy) ingesteld'
            : 'api/auth.php mist de cookie-flags; herstel de session_set_cookie_params()',
    ];

    // 9. TRUSTED_PROXY_IPS (informatief)
    $proxies = trim((string)($values['TRUSTED_PROXY_IPS'] ?? ''));
    $checks[] = [
        'name' => 'TRUSTED_PROXY_IPS',
        'ok' => true,
        'severity' => 'info',
        'detail' => $proxies !== ''
            ? $proxies
            : 'niet ingesteld — alleen relevant als de app achter een reverse proxy draait',
    ];

    // 10. Uploads-map (Modellenbank) niet direct bereikbaar
    $uploadsHtaccess = (string)@file_get_contents($root . '/uploads/.htaccess');
    $uploadsWebconfig = (string)@file_get_contents($root . '/uploads/web.config');
    $uploadsBlocked = str_contains($uploadsHtaccess, 'Require all denied')
        || str_contains($uploadsWebconfig, 'fileExtensions');
    $checks[] = [
        'name' => 'uploads/ niet direct bereikbaar',
        'ok' => $uploadsBlocked,
        'severity' => 'warning',
        'detail' => $uploadsBlocked
            ? 'geblokkeerd via .htaccess' . (str_contains($uploadsWebconfig, 'fileExtensions') ? ' en web.config' : '')
            : 'geen blokkade gevonden in uploads/ (.htaccess met "Require all denied" of web.config)',
    ];

    // 11. Migraties bij (schema volledig). De verse installatie (install.php)
    //     zet db_version op 1; zonder de resterende migraties ontbreekt de
    //     hele WWFT/AMLR-module. De verwachte eindversie lezen we uit de
    //     migratiebestanden, zodat dit niet hardcoded hoeft te worden.
    $migrationFiles = glob($root . '/api/migrations/*.sql');
    $expectedVersion = 0;
    if (is_array($migrationFiles)) {
        foreach ($migrationFiles as $file) {
            if (preg_match('/^(\d+)_/', basename($file), $m)) {
                $expectedVersion = max($expectedVersion, (int)$m[1]);
            }
        }
    }
    $currentVersion = isset($values['DB_VERSION']) ? (int)$values['DB_VERSION'] : null;
    if ($currentVersion === null) {
        // Geen DB-context: rapporteer wat er verwacht wordt.
        $checks[] = [
            'name' => 'Databasemigraties bij (WWFT/AMLR-module)',
            'ok' => $expectedVersion > 0,
            'severity' => 'info',
            'detail' => $expectedVersion > 0
                ? "verwacht db_version = $expectedVersion; controleer met: php scripts/migrate.php --dry-run"
                : 'geen migratiebestanden gevonden in api/migrations/',
        ];
    } else {
        $migrationsOk = $currentVersion >= $expectedVersion;
        $checks[] = [
            'name' => 'Databasemigraties bij (WWFT/AMLR-module)',
            'ok' => $migrationsOk,
            'severity' => 'critical',
            'detail' => $migrationsOk
                ? "db_version = $currentVersion (verwacht >= $expectedVersion)"
                : "db_version = $currentVersion, maar $expectedVersion is verwacht — draai: php scripts/migrate.php --backup",
        ];
    }

    return $checks;
}

// --- CLI-gedeelte (alleen bij directe uitvoering, niet bij includen) ------
$invokedDirectly = ($_SERVER['argv'][0] ?? '') !== '' && realpath($_SERVER['argv'][0]) === __FILE__;
if (!$invokedDirectly) {
    return; // alleen de functiedefinitie beschikbaar maken (voor unit-tests)
}

$projectRoot = realpath(__DIR__ . '/..') ?: __DIR__ . '/..';

$values = [
    'APP_DEBUG' => env('APP_DEBUG', 'false'),
    'CREDENTIALS_KEY' => env('CREDENTIALS_KEY', ''),
    'DB_PASS' => env('DB_PASS', ''),
    'BACKUP_DIR' => env('BACKUP_DIR', ''),
    'TRUSTED_PROXY_IPS' => env('TRUSTED_PROXY_IPS', ''),
];

// De huidige db_version lezen als de database bereikbaar is. Lukt dat niet,
// dan blijft de migratiecheck informatief in plaats van een fout te geven:
// de checklist draait ook lokaal waar nog geen database is.
$values['DB_VERSION'] = null;
try {
    require_once __DIR__ . '/../api/db.php';
    $probe = db();
    $values['DB_VERSION'] = (int)$probe->query('SELECT COALESCE(MAX(version), 0) FROM db_version')->fetchColumn();
} catch (Throwable $e) {
    // Geen database (lokaal, of nog niet geïnstalleerd): controleer niet streng.
}

echo "Productieserver-hardening checklist\n";
echo str_repeat('-', 64) . "\n";

$failures = 0;
foreach (securityChecks($projectRoot, $values) as $check) {
    $label = $check['severity'] === 'info'
        ? 'INFO'
        : ($check['ok'] ? 'OK' : 'FAIL');
    $mark = $check['severity'] === 'info' ? '  ' : ($check['ok'] ? '[OK]' : '[FAIL]');
    printf("%-5s %-45s %s\n", $mark, $check['name'] . ':', $check['detail']);
    if (!$check['ok']) {
        $failures++;
    }
}

echo str_repeat('-', 64) . "\n";
if ($failures === 0) {
    echo "Resultaat: alles ok\n";
    exit(0);
}
echo "Resultaat: $failures controle(s) gefaald — herstel deze voordat je de server in productie neemt.\n";
exit(1);
