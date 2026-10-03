<?php
declare(strict_types=1);

define('MIGRATIONS_DIR', __DIR__ . '/migrations');

function getDbVersion(PDO $pdo): int {
    try {
        $stmt = $pdo->query('SELECT COALESCE(MAX(version), 0) FROM db_version');
        return (int)$stmt->fetchColumn();
    } catch (PDOException $e) {
        return 0;
    }
}

function getPendingMigrations(int $currentVersion): array {
    $files = glob(MIGRATIONS_DIR . '/*.sql');
    if ($files === false) return [];

    $pending = [];
    foreach ($files as $file) {
        $basename = basename($file);
        if (!preg_match('/^(\d+)_/', $basename, $m)) continue;
        $version = (int)$m[1];
        if ($version > $currentVersion) {
            $pending[] = ['file' => $file, 'version' => $version, 'name' => $basename];
        }
    }
    usort($pending, fn($a, $b) => $a['version'] - $b['version']);
    return $pending;
}

/**
 * MySQL-foutnummers die betekenen "deze DDL is al verzorgd".
 *
 * `schema.sql` bevat een snapshot die inmiddels verder loopt dan migratie 001
 * (bv. `clients.client_number` uit 003). Een verse install past eerst schema.sql
 * toe en draait daarna de migratieketen, waardoor een niet-idempotente
 * `ADD COLUMN` op een al bestaande kolom zou falen. Dat is geen echte fout:
 * het gewenste eindresultaat is al bereikt en de migratie mag doorgaan.
 *
 * `1062` (duplicate entry) staat er bewust NIET in: een echte dubbele waarde is
 * een dataprobleem dat zichtbaar moet blijven.
 */
function isAlreadySatisfied(PDOException $e): bool {
    $code = isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
    if (in_array($code, [
        1050, // Table already exists
        1060, // Duplicate column name
        1061, // Duplicate key name
        1091, // Can't DROP; column/key does not exist
        1826, // Duplicate foreign key constraint name
        1359, // Trigger already exists
    ], true)) {
        return true;
    }

    // MariaDB meldt een dubbele foreign key NIET als 1826 maar als
    // 1005 met errno 121 ("Duplicate key on write or update"). Zonder deze
    // alinea faalt elke herhaalde uitvoering van 046 op een MariaDB-host
    // (zoals XAMPP), terwijl MySQL 8 wél netjes 1826 geeft.
    if ($code === 1005) {
        $driverCode = (int)($e->errorInfo[2] ?? 0);
        $message = $e->getMessage();
        if ($driverCode === 121
            || stripos($message, 'Duplicate key') !== false
        ) {
            return true;
        }
    }

    return false;
}

/** Verwijdert SQL-commentaar en splitst het bestand op afzonderlijke statements. */
function splitMigrationStatements(string $sql): array {
    //-commentaar weghalen (geen string-literalen met ';' in deze migraties).
    $sql = preg_replace('/^\s*--[^\n]*$/m', '', $sql);
    $sql = preg_replace('#/\*.*?\*/#s', '', $sql);

    $statements = [];
    foreach (explode(';', $sql) as $stmt) {
        $stmt = trim($stmt);
        if ($stmt === '') continue;
        $statements[] = $stmt;
    }
    return $statements;
}

function runMigration(PDO $pdo, array $migration, ?int &$skipped = null): ?string {
    $sql = file_get_contents($migration['file']);
    if ($sql === false || trim($sql) === '') return null;

    $skippedCount = 0;

    // Statement voor statement uitvoeren: één al aanwezige kolom mag de rest
    // van dezelfde migratie (bv. de 10 kolommen in 009) niet overslaan.
    foreach (splitMigrationStatements($sql) as $stmt) {
        try {
            $pdo->exec($stmt);
        } catch (PDOException $e) {
            if (isAlreadySatisfied($e)) {
                $skippedCount++;
                continue;
            }
            return sprintf(
                'MySQL %d: %s | statement: %s',
                isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0,
                $e->getMessage(),
                substr(preg_replace('/\s+/', ' ', $stmt), 0, 160)
            );
        }
    }

    try {
        $insert = $pdo->prepare('INSERT IGNORE INTO db_version (version, name) VALUES (?, ?)');
        $insert->execute([$migration['version'], $migration['name']]);
    } catch (Exception $e) {
        return 'db_version registratie mislukt: ' . $e->getMessage();
    }

    $skipped = $skippedCount;
    return null;
}

function runPendingMigrations(PDO $pdo): array {
    $current = getDbVersion($pdo);
    $pending = getPendingMigrations($current);
    $results = [];

    foreach ($pending as $m) {
        $skippedCount = 0;
        $error = runMigration($pdo, $m, $skippedCount);
        $results[] = [
            'version' => $m['version'],
            'name' => $m['name'],
            'ok' => $error === null,
            'error' => $error,
            'skipped' => $skippedCount,
        ];
        if ($error !== null) break;
    }

    return $results;
}
