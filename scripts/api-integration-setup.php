<?php
declare(strict_types=1);

/**
 * scripts/api-integration-setup.php
 *
 * Bouwt een testdatabase op voor de API-integratietests (scripts/api-integration.php).
 * Wordt aangeroepen vanuit CI (en lokaal) en is idempotent:
 *   1. schema.sql toepassen (zonder CREATE DATABASE/USER/GRANT/FLUSH/USE),
 *   2. migraties 002-023 toepassen (duplicate-column/index/drop wordt genegeerd),
 *   3. testgebruikers aanmaken.
 *
 * Configuratie via omgevingsvariabelen:
 *   DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS
 *   APP_DEBUG (bool), CREDENTIALS_KEY (64 hex-tekens, optioneel)
 *   TEST_ADMIN_NAME, TEST_ADMIN_PASS, TEST_WORKER_NAME, TEST_WORKER_PASS
 *   ENV_FILE  — pad waar de test-.env geschreven wordt (default: <root>/.env)
 *   KANTOOR_ENV_FILE — pad dat api/config.php leest (default: <root>/.env)
 *
 * Gebruik in CI:
 *   ENV_FILE=test.env KANTOOR_ENV_FILE=test.env php scripts/api-integration-setup.php
 */

function envStr(string $key, string $default = ''): string {
    $value = getenv($key);
    return ($value === false || $value === '') ? $default : $value;
}

$root = dirname(__DIR__);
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

if ($adminPass === '' || $workerPass === '') {
    fwrite(STDERR, "TEST_ADMIN_PASS en TEST_WORKER_PASS zijn verplicht.\n");
    exit(1);
}

// .env (test) schrijven — raakt de lokale dev-.env alleen als ENV_FILE expliciet anders is.
$envFile = envStr('ENV_FILE', $root . '/.env');
$envContent = "DB_HOST=$dbHost\nDB_PORT=$dbPort\nDB_NAME=$dbName\nDB_USER=$dbUser\nDB_PASS=$dbPass\nAPP_DEBUG=$appDebug\n";
if ($credentialsKey !== '') {
    $envContent .= "CREDENTIALS_KEY=$credentialsKey\n";
}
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

/** Voer SQL uit, negeer 'duplicate column/index' en 'can't drop' (idempotent). */
function execTolerant(PDO $pdo, string $sql, array &$errors, string $label): void {
    try {
        $pdo->exec($sql);
    } catch (PDOException $e) {
        $code = (int)($e->errorInfo[1] ?? 0); // MySQL-specifieke foutcode (1060/1061/1091)
        // 1060 = duplicate column, 1061 = duplicate key, 1091 = can't drop (ontbreekt al)
        if (in_array($code, [1060, 1061, 1091], true)) {
            return;
        }
        $errors[] = "$label: " . $e->getMessage();
    }
}

/**
 * Splits SQL op ';' maar respecteert commentaar en string-literals,
 * zodat een ';' in een commentaar of string het statement niet breekt.
 * Ondersteunt -- / # lijncommentaar en blokcommentaar.
 */
function splitStatements(string $sql): array {
    $statements = [];
    $current = '';
    $len = strlen($sql);
    $inString = null;
    $inLineComment = false;
    $inBlockComment = false;

    for ($i = 0; $i < $len; $i++) {
        $c = $sql[$i];
        $next = $i + 1 < $len ? $sql[$i + 1] : '';

        if ($inLineComment) {
            $current .= $c;
            if ($c === "\n") $inLineComment = false;
            continue;
        }
        if ($inBlockComment) {
            $current .= $c;
            if ($c === '*' && $next === '/') {
                $current .= $next;
                $inBlockComment = false;
                $i++;
            }
            continue;
        }
        if ($inString !== null) {
            $current .= $c;
            if ($c === '\\' && $next !== '') {
                $current .= $next;
                $i++;
                continue;
            }
            if ($c === $inString) $inString = null;
            continue;
        }

        if ($c === '-' && $next === '-') {
            $inLineComment = true;
            $current .= '--';
            $i++;
            continue;
        }
        if ($c === '#') {
            $inLineComment = true;
            $current .= $c;
            continue;
        }
        if ($c === '/' && $next === '*') {
            $inBlockComment = true;
            $current .= '/*';
            $i++;
            continue;
        }
        if ($c === "'" || $c === '"' || $c === '`') {
            $inString = $c;
            $current .= $c;
            continue;
        }
        if ($c === ';') {
            $trimmed = trim($current);
            if ($trimmed !== '') $statements[] = $trimmed;
            $current = '';
            continue;
        }
        $current .= $c;
    }
    $trimmed = trim($current);
    if ($trimmed !== '') $statements[] = $trimmed;

    return $statements;
}

/** Strip voorafgaande SQL-commentaar (--, #, blok) van een statement voor patroonherkenning. */
function stripLeadingComments(string $stmt): string {
    return preg_replace('/^\s*((--[^\n]*(?:\n|$))|(\#[^\n]*(?:\n|$))|(\/\*.*?\*\/))+/is', '', $stmt) ?? $stmt;
}

/** Voer een SQL-bestand uit, statement voor statement, tolerant bij duplicates. */
function execSqlFile(PDO $pdo, string $path, array &$errors, callable $shouldSkip): void {
    $sql = file_get_contents($path);
    if ($sql === false) {
        $errors[] = "Kan bestand niet lezen: $path";
        return;
    }
    foreach (splitStatements($sql) as $stmt) {
        if ($shouldSkip($stmt)) continue;
        execTolerant($pdo, $stmt, $errors, basename($path));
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
$seed = $pdo->prepare(
    'INSERT INTO users (name, password_hash, role) VALUES (?, ?, ?) ' .
    'ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = VALUES(role)'
);
$seed->execute([$adminName, password_hash($adminPass, PASSWORD_DEFAULT), 'beheerder']);
$seed->execute([$workerName, password_hash($workerPass, PASSWORD_DEFAULT), 'medewerker']);

if ($errors !== []) {
    fwrite(STDERR, "Setup-fouten (" . count($errors) . "):\n" . implode("\n", $errors) . "\n");
    exit(1);
}

echo "Testdatabase '$dbName' gereed (schema + " . count($migrationFiles) . " migraties + testgebruikers).\n";
