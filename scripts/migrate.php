<?php
declare(strict_types=1);

/**
 * scripts/migrate.php
 *
 * CLI-database-migratierunner. Draait alle pending migraties uit
 * api/migrations/ idempotent en is bedoeld voor de deploy-pipeline én
 * voor lokaal gebruik. Vereist geen webserver.
 *
 * Gebruik:
 *   php scripts/migrate.php [opties]
 *
 * Opties:
 *   --dry-run          Toon alleen welke migraties er zouden draaien.
 *   --backup           Maak vóór migreren een mysqldump-back-up buiten de webroot.
 *   --backup-dir=<pad> Map voor de back-up (default: één niveau boven de webroot).
 *   --env=<pad>        .env-bestand (default: KANTOOR_ENV_FILE of <projectroot>/.env).
 *
 * Exit-codes:
 *   0 = niets pending of alle migraties gelukt
 *   1 = fout (DB-connectie, ontbrekende db_version, migratie mislukt, onbekende optie)
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Alleen via de commandoregel bruikbaar.');
}

// Opties parsen vóór het laden van config.php, zodat --env het .env-bestand kiest.
$args = $_SERVER['argv'] ?? [];
$options = [
    'dry-run' => false,
    'backup' => false,
    'backup-dir' => null,
];
foreach (array_slice($args, 1) as $arg) {
    if ($arg === '--dry-run') { $options['dry-run'] = true; continue; }
    if ($arg === '--backup') { $options['backup'] = true; continue; }
    if (str_starts_with($arg, '--backup-dir=')) {
        $options['backup-dir'] = substr($arg, strlen('--backup-dir='));
        continue;
    }
    if (str_starts_with($arg, '--env=')) {
        $path = substr($arg, strlen('--env='));
        if ($path !== '') putenv('KANTOOR_ENV_FILE=' . $path);
        continue;
    }
    fwrite(STDERR, "Onbekende optie: $arg\n");
    fwrite(STDERR, "Gebruik: php scripts/migrate.php [--dry-run] [--backup] [--backup-dir=<pad>] [--env=<pad>]\n");
    exit(1);
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/../api/migrate.php';

/** Zoek een mysqldump-binary (zelfde aanpak als update.php). */
function findMysqldump(): ?string {
    $candidates = ['mysqldump', 'C:\xampp\mysql\bin\mysqldump.exe', '/usr/bin/mysqldump'];
    foreach ($candidates as $bin) {
        if (file_exists($bin)) return $bin;
        $output = [];
        $code = 1;
        if (PHP_OS_FAMILY === 'Windows') {
            exec('where ' . escapeshellarg($bin) . ' 2>nul', $output, $code);
        } else {
            exec('command -v ' . escapeshellarg($bin) . ' 2>/dev/null', $output, $code);
        }
        if ($code === 0 && ($output[0] ?? '') !== '') return $output[0];
    }
    return null;
}

/** Maak een back-up via mysqldump. Geeft null bij succes, anders een foutmelding. */
function makeBackup(string $dir): ?string {
    if (!is_dir($dir) && !mkdir($dir, 0777, true) && !is_dir($dir)) {
        return 'Back-upmap kon niet aangemaakt worden: ' . $dir;
    }
    $mysqldump = findMysqldump();
    if ($mysqldump === null) {
        return 'mysqldump niet gevonden. Back-up overgeslagen.';
    }

    $cmd = sprintf('%s -h %s -P %s -u %s',
        escapeshellarg($mysqldump),
        escapeshellarg(DB_HOST),
        escapeshellarg(DB_PORT),
        escapeshellarg(DB_USER)
    );
    $tempCnf = null;
    if (DB_PASS !== '') {
        $tempCnf = sys_get_temp_dir() . '/kantoor_migrate_' . uniqid() . '.cnf';
        file_put_contents($tempCnf, "[client]\nuser=\"" . DB_USER . "\"\npassword=\"" . DB_PASS . "\"\n");
        $cmd .= ' --defaults-extra-file=' . escapeshellarg($tempCnf) . ' --no-tablespaces';
    }
    $cmd .= ' ' . escapeshellarg(DB_NAME) . ' 2>&1';
    $output = shell_exec($cmd);
    if ($tempCnf !== null) @unlink($tempCnf);

    if ($output === null) {
        return 'mysqldump-commando mislukt.';
    }
    $file = $dir . '/pre_migrate_' . date('Y-m-d_His') . '.sql';
    file_put_contents($file, $output);
    return null;
}

try {
    $pdo = db();
} catch (PDOException $e) {
    fwrite(STDERR, 'DB-connectie mislukt: ' . $e->getMessage() . "\n");
    exit(1);
}

// db_version-tabel moet bestaan (aangelegd door install.php / schema.sql).
try {
    $pdo->query('SELECT 1 FROM db_version LIMIT 1');
} catch (PDOException $e) {
    fwrite(STDERR, "Tabel 'db_version' ontbreekt. Voer eerst de installatie uit (install.php of schema.sql).\n");
    exit(1);
}

$current = getDbVersion($pdo);
$pending = getPendingMigrations($current);

echo 'Database: ' . DB_NAME . ' op ' . DB_HOST . ':' . DB_PORT . "\n";
echo 'Huidige versie: v' . $current . "\n";

if ($pending === []) {
    echo "Database is up-to-date. Geen migraties beschikbaar.\n";
    exit(0);
}

echo 'Beschikbare migraties (' . count($pending) . "):\n";
foreach ($pending as $m) {
    printf("  v%-3d %s\n", $m['version'], $m['name']);
}

if ($options['dry-run']) {
    echo "\n(--dry-run: er wordt niets uitgevoerd)\n";
    exit(0);
}

if ($options['backup']) {
    $backupDir = $options['backup-dir'] ?: dirname(__DIR__, 3) . '/backups';
    $err = makeBackup($backupDir);
    if ($err !== null) {
        fwrite(STDERR, 'Back-up mislukt: ' . $err . "\n");
        exit(1);
    }
    echo "\nBack-up gemaakt in: " . $backupDir . "\n";
}

$results = runPendingMigrations($pdo);
$failures = 0;
echo "\nResultaten:\n";
foreach ($results as $r) {
    $status = $r['ok'] ? 'OK' : 'FOUT: ' . $r['error'];
    printf("  v%-3d %-45s %s\n", $r['version'], $r['name'], $status);
    if (!$r['ok']) $failures++;
}

if ($failures > 0) {
    fwrite(STDERR, "\n$failures migratie(s) mislukt.\n");
    exit(1);
}

echo "\nAlle migraties uitgevoerd.\n";
exit(0);
