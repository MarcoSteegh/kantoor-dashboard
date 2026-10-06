<?php
declare(strict_types=1);

/**
 * scripts/api-integration-setup.php
 *
 * Bouwt een testdatabase op voor de API-integratietests (scripts/api-integration.php).
 * Wordt aangeroepen vanuit CI (en lokaal) en is idempotent:
 *   1. schema.sql toepassen (zonder CREATE DATABASE/USER/GRANT/FLUSH/USE),
 *   2. alle migraties vanaf 002 toepassen (duplicate-column/index/drop wordt genegeerd),
 *   3. testgebruikers aanmaken.
 *
 * Configuratie via omgevingsvariabelen:
 *   DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS
 *   APP_DEBUG (bool), CREDENTIALS_KEY (64 hex-tekens, optioneel)
 *   TEST_ADMIN_NAME, TEST_ADMIN_PASS, TEST_WORKER_NAME, TEST_WORKER_PASS
 *   ENV_FILE  — pad waar de test-.env geschreven wordt (default: <root>/.env)
 *   KANTOOR_ENV_FILE — pad dat api/config.php leest (default: <root>/.env)
 *   SETUP_ALLOW_ROOT_ENV — alleen samen met de reden hiervoor: toestaan dat
 *     alsnog de projectroot-`.env` overschreven wordt (testomgeving zonder
 *     bestaande dev-configuratie).
 *
 * Bescherming: de projectroot-`.env` wordt geweigerd als schrijfdoel, tenzij
 * expliciet vrijgegeven met SETUP_ALLOW_ROOT_ENV=1. Dit script schrijft alleen
 * testwaarden en een overrun zonder ENV_FILE wiste op 05-10-2026 per ongeluk de
 * lokale dev-.env (incl. de Simplicate-credentials). Gebruik in CI:
 *   ENV_FILE=test.env KANTOOR_ENV_FILE=test.env php scripts/api-integration-setup.php
 */

function envStr(string $key, string $default = ''): string {
    $value = getenv($key);
    return ($value === false || $value === '') ? $default : $value;
}

$root = dirname(__DIR__);

require_once __DIR__ . '/sql-runner.php';

$dbHost = envStr('DB_HOST', '127.0.0.1');
$dbPort = envStr('DB_PORT', '3306');
$dbName = envStr('DB_NAME', 'kantoor_dashboard');
$dbUser = envStr('DB_USER', 'kantoor');
$dbPass = envStr('DB_PASS', '');
$appDebug = envStr('APP_DEBUG', 'false');
$credentialsKey = envStr('CREDENTIALS_KEY', '');

$adminName = envStr('TEST_ADMIN_NAME', 'admin');
$adminPass = envStr('TEST_ADMIN_PASS', '');
$workerName = envStr('TEST_WORKER_NAME', 'medewerker');
$workerPass = envStr('TEST_WORKER_PASS', '');

// Vast TOTP-testgeheim voor de testbeheerder. Must match TOTP_TEST_SECRET in
// scripts/api-integration.php en e2e/totp.ts, zodat elke testrun (ook parallel)
// de 6-cijferige code kan berekenen. Base32, geen padding.
const TEST_TOTP_SECRET = 'KANTOOR2FATESTSEEDABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

if ($adminPass === '' || $workerPass === '') {
    fwrite(STDERR, "TEST_ADMIN_PASS en TEST_WORKER_PASS zijn verplicht.\n");
    exit(1);
}

// .env (test) schrijven — raakt de lokale dev-.env alleen als ENV_FILE expliciet anders is.
$envFile = envStr('ENV_FILE', $root . '/.env');

// Sprint 2026-10-05: een run zonder ENV_FILE overschreef de dev-.env. Guard:
// de projectroot-`.env` is alleen beschrijfbaar met expliciete SETUP_ALLOW_ROOT_ENV=1.
$normalizePath = static fn (string $p): string => strtolower(rtrim(str_replace('\\', '/', $p), '/'));
$rootEnv = $normalizePath($root . '/.env');
if ($normalizePath($envFile) === $rootEnv && envStr('SETUP_ALLOW_ROOT_ENV', '0') !== '1') {
    fwrite(STDERR, "Weiger: ENV_FILE verwijst naar de projectroot-`.env`, die schrijft dit script niet meer " . "over (voorkomt verlies van dev-configuratie, zie 05-10-2026).\n");
    fwrite(STDERR, "Kies een apart testbestand, bijv.:\n");
    fwrite(STDERR, "  ENV_FILE=\$PWD/.env.test KANTOOR_ENV_FILE=\$PWD/.env.test php scripts/api-integration-setup.php\n");
    fwrite(STDERR, "Alleen in een geïsoleerde testomgeving: SETUP_ALLOW_ROOT_ENV=1 om dit te negeren.\n");
    exit(1);
}

$envContent = "DB_HOST=$dbHost\nDB_PORT=$dbPort\nDB_NAME=$dbName\nDB_USER=$dbUser\nDB_PASS=$dbPass\nAPP_DEBUG=$appDebug\n";
if ($credentialsKey !== '') {
    $envContent .= "CREDENTIALS_KEY=$credentialsKey\n";
}

// Back-upstatus (healthcheck): een dummy-back-up op een CI-temp-map, zodat de
// health-endpoint een aanwezige back-up rapporteert (i.p.v. no_backup).
$ciBackupDir = rtrim(sys_get_temp_dir(), '/\\') . '/kantoor_ci_backups_' . getmypid();
@mkdir($ciBackupDir, 0777, true);
@file_put_contents($ciBackupDir . '/kantoor_dashboard_2026-01-01_000000.sql.zip', 'ci-dummy-backup');
$envContent .= "BACKUP_DIR=$ciBackupDir\n";

file_put_contents($envFile, $envContent);
echo "Test-.env geschreven: $envFile\n";

// Verbind met retry (MySQL kan nog opstarten in CI).
$dsn = "mysql:host=$dbHost;port=$dbPort;dbname=$dbName;charset=utf8mb4";
$pdo = null;
for ($i = 0; $i < 20; $i++) {
    try {
        $pdo = new PDO($dsn, $dbUser, $dbPass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        break;
    } catch (PDOException $e) {
        if ($i === 19) {
            fwrite(STDERR, "DB-connectie mislukt: " . $e->getMessage() . "\n");
            exit(1);
        }
        sleep(1);
    }
}

$errors = [];

// 1) schema.sql (skip CREATE DATABASE / CREATE USER / GRANT / FLUSH / USE)
$skipStatements = static function (string $stmt): bool {
    $upper = strtoupper(substr(stripLeadingComments($stmt), 0, 20));
    return str_contains($upper, 'CREATE DATABASE')
        || str_contains($upper, 'CREATE USER')
        || str_contains($upper, 'GRANT')
        || str_contains($upper, 'FLUSH')
        || str_contains($upper, 'USE ');
};
execSqlFile($pdo, $root . '/schema.sql', $errors, $skipStatements);

$pdo->exec("INSERT IGNORE INTO db_version (version, name) VALUES (1, '001_initial.sql')");

// 2) migraties 002-023 (001 is een lege marker)
$migrationFiles = [];
foreach (glob($root . '/api/migrations/*.sql') ?: [] as $file) {
    if (preg_match('/^(\d+)_/', basename($file), $m)) {
        $version = (int)$m[1];
        if ($version >= 2) {
            $migrationFiles[$version] = $file;
        }
    }
}
ksort($migrationFiles);
foreach ($migrationFiles as $version => $file) {
    // Migraties eindigen met INSERT INTO db_version; versie-administratie doet dit script zelf.
    $skipDbVersion = static function (string $stmt): bool {
        $cleaned = stripLeadingComments($stmt);
        return preg_match('/^INSERT\s+INTO\s+`?db_version`?\s/i', $cleaned) === 1;
    };
    execSqlFile($pdo, $file, $errors, $skipDbVersion);
    $stmt = $pdo->prepare('INSERT IGNORE INTO db_version (version, name) VALUES (?, ?)');
    $stmt->execute([$version, basename($file)]);
}

// 3) testgebruikers (beheerder + medewerker)
// De beheerder krijgt 2FA vooraf ingeschakeld met een vast testgeheim, zodat de
// integratie- én e2e-tests (parallel) elke keer de code kunnen berekenen.
$seed = $pdo->prepare(
    'INSERT INTO users (name, password_hash, role, totp_secret, totp_enabled) VALUES (?, ?, ?, ?, ?) ' .
    'ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = VALUES(role), ' .
    'totp_secret = VALUES(totp_secret), totp_enabled = VALUES(totp_enabled)'
);
$seed->execute([$adminName, password_hash($adminPass, PASSWORD_DEFAULT), 'beheerder', TEST_TOTP_SECRET, 1]);
$seed->execute([$workerName, password_hash($workerPass, PASSWORD_DEFAULT), 'medewerker', null, 0]);

if ($errors !== []) {
    fwrite(STDERR, "Setup-fouten (" . count($errors) . "):\n" . implode("\n", $errors) . "\n");
    exit(1);
}

echo "Testdatabase '$dbName' gereed (schema + " . count($migrationFiles) . " migraties + testgebruikers).\n";
