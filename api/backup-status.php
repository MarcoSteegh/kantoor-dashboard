<?php
declare(strict_types=1);
// api/backup-status.php — status van de database-back-ups voor het
// statusoverzicht (api/health.php). Leest alleen het bestandssysteem en het
// resultaat van de laatste restore-test; geen DB, dus eenvoudig unit-testbaar.
//
// De back-upmap is configureerbaar via BACKUP_DIR (in .env) en valt standaard
// buiten de webroot (zelfde locatie als backup.ps1 / scripts/migrate.php).

require_once __DIR__ . '/config.php';

/** Bestandsnaam van het restore-testresultaat dat scripts/test_restore.ps1 schrijft. */
const RESTORE_TEST_FILE = 'restore-test.json';

/**
 * Back-upmap: BACKUP_DIR uit .env, anders buiten de webroot
 * (twee niveaus boven de projectroot, bijv. C:\xampp\backups).
 */
function backupDir(): string {
    $dir = env('BACKUP_DIR', '');
    if ($dir !== '') {
        return rtrim($dir, '/\\');
    }
    return dirname(__DIR__, 3) . '/backups';
}

/**
 * Nieuwste back-upbestand (kantoor_dashboard_*) in een map.
 * Sorteert op wijzigingsdatum, zodat .sql en .sql.zip beide tellen.
 */
function latestBackupFile(string $dir): ?string {
    if (!is_dir($dir)) return null;
    $latest = null;
    $latestMtime = 0;
    foreach ((array)glob($dir . '/kantoor_dashboard_*') as $file) {
        if (!is_file($file)) continue;
        $mtime = filemtime($file);
        if ($mtime !== false && $mtime > $latestMtime) {
            $latestMtime = $mtime;
            $latest = $file;
        }
    }
    return $latest;
}

/**
 * Leest het resultaat van de laatste restore-test (restore-test.json).
 *
 * @return array{ran:bool, ok:bool|null, last_run:string|null, detail:string|null}
 */
function restoreTestStatus(?string $dir = null): array {
    $dir = $dir ?? backupDir();
    $file = rtrim($dir, '/\\') . '/' . RESTORE_TEST_FILE;
    if (!is_file($file)) {
        return ['ran' => false, 'ok' => null, 'last_run' => null, 'detail' => null];
    }
    $raw = @file_get_contents($file);
    $data = $raw !== false ? json_decode($raw, true) : null;
    if (!is_array($data)) {
        return ['ran' => true, 'ok' => null, 'last_run' => null, 'detail' => 'restore-test.json is onleesbaar.'];
    }
    return [
        'ran' => true,
        'ok' => isset($data['ok']) ? (bool)$data['ok'] : null,
        'last_run' => isset($data['last_run']) && is_string($data['last_run']) ? $data['last_run'] : null,
        'detail' => isset($data['detail']) && is_string($data['detail']) ? $data['detail'] : null,
    ];
}

/**
 * Volledige back-upstatus voor het statusoverzicht.
 *
 * @return array{dir:string, exists:bool, latest:string|null, latest_age_hours:float|null, size:int|null, restore:array}
 */
function backupStatus(?string $dir = null): array {
    $dir = $dir ?? backupDir();
    $latest = latestBackupFile($dir);
    $restore = restoreTestStatus($dir);
    if ($latest === null) {
        return [
            'dir' => $dir,
            'exists' => false,
            'latest' => null,
            'latest_age_hours' => null,
            'size' => null,
            'restore' => $restore,
        ];
    }
    $mtime = filemtime($latest);
    $ageHours = $mtime !== false ? (time() - $mtime) / 3600.0 : null;
    return [
        'dir' => $dir,
        'exists' => true,
        'latest' => basename($latest),
        'latest_age_hours' => $ageHours !== null ? round($ageHours, 1) : null,
        'size' => (int)filesize($latest),
        'restore' => $restore,
    ];
}
