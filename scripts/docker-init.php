<?php
declare(strict_types=1);

/**
 * scripts/docker-init.php
 *
 * Idempotente provisioning voor de Docker-dev-omgeving (CLI-only).
 * Draait via het entrypoint van de php-container vóór Apache start en
 * gebruikt dezelfde tolerante SQL-runner als de CI-testdatabase
 * (scripts/sql-runner.php):
 *   1. schema.sql toepassen (zonder CREATE DATABASE/USER/GRANT/FLUSH/USE)
 *   2. migraties 002+ toepassen (duplicate column/index/drop wordt genegeerd)
 *   3. eerste beheerder aanmaken als er nog geen gebruikers zijn
 *
 * Configuratie komt uit api/config.php via KANTOOR_ENV_FILE (gezet door het entrypoint).
 * Admin-account: env ADMIN_NAME (default 'admin') en ADMIN_PASS (default 'AdminDocker1234!').
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Alleen via de commandoregel bruikbaar.');
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/sql-runner.php';

$root = dirname(__DIR__);

// 1) Leeg schema laden als 'users' nog niet bestaat (anders overslaan; idempotent).
$usersExist = false;
$pdo = db();
try {
    $pdo->query('SELECT 1 FROM users LIMIT 1');
    $usersExist = true;
} catch (PDOException $e) {
    // tabel bestaat nog niet — hieronder laden
}

$errors = [];
if (!$usersExist) {
    echo "Schema niet gevonden — schema.sql laden (tolerant).\n";
    $skipStatements = static function (string $stmt): bool {
        $upper = strtoupper(substr(stripLeadingComments($stmt), 0, 20));
        return str_contains($upper, 'CREATE DATABASE')
            || str_contains($upper, 'CREATE USER')
            || str_contains($upper, 'GRANT')
            || str_contains($upper, 'FLUSH')
            || str_contains($upper, 'USE ');
    };
    execSqlFile($pdo, $root . '/schema.sql', $errors, $skipStatements);
    if ($errors !== []) {
        fwrite(STDERR, "Schema-fouten:\n" . implode("\n", $errors) . "\n");
        exit(1);
    }
    $pdo->exec("INSERT IGNORE INTO db_version (version, name) VALUES (1, '001_initial.sql')");
    echo "Schema geladen (db_version = 1).\n";
} else {
    echo "Schema al aanwezig.\n";
}

// 2) Migraties 002+ toepassen (001 is een lege marker). Versie-administratie doet dit script zelf.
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
$applied = 0;
foreach ($migrationFiles as $version => $file) {
    // Migraties eindigen met INSERT INTO db_version; versie-administratie doet dit script zelf.
    $skipDbVersion = static function (string $stmt): bool {
        $cleaned = stripLeadingComments($stmt);
        return preg_match('/^INSERT\s+INTO\s+`?db_version`?\s/i', $cleaned) === 1;
    };
    $before = $errors;
    execSqlFile($pdo, $file, $errors, $skipDbVersion);
    $stmt = $pdo->prepare('INSERT IGNORE INTO db_version (version, name) VALUES (?, ?)');
    $stmt->execute([$version, basename($file)]);
    if ($before !== $errors) {
        fwrite(STDERR, "Migratie v$version (" . basename($file) . ") mislukt:\n" . implode("\n", array_slice($errors, count($before))) . "\n");
        exit(1);
    }
    $applied++;
}
if ($errors !== []) {
    fwrite(STDERR, "Provisioning-fouten (" . count($errors) . "):\n" . implode("\n", $errors) . "\n");
    exit(1);
}
echo "Migraties gecontroleerd/uitgevoerd ($applied bestanden).\n";

// 3) Eerste beheerder aanmaken als er nog geen gebruikers zijn.
$count = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
if ($count === 0) {
    $adminName = getenv('ADMIN_NAME') ?: 'admin';
    $adminPass = getenv('ADMIN_PASS') ?: 'AdminDocker1234!';
    $hash = password_hash($adminPass, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare('INSERT INTO users (name, password_hash, role) VALUES (?, ?, ?)');
    $stmt->execute([$adminName, $hash, 'beheerder']);
    echo "Beheerder '$adminName' aangemaakt (wachtwoord: $adminPass).\n";
} else {
    echo "Gebruikers bestaan al ($count).\n";
}

echo "Klaar.\n";
