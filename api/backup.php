<?php
declare(strict_types=1);
// api/backup.php — Handmatige database backup (admin-only)
// GET: voer backup uit en download het bestand
// Gebruik:/api/backup.php of schedule via cron/Task Scheduler

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/mysqldump.php';
require_once __DIR__ . '/backup-status.php';

if (PHP_SAPI === 'cli') {
    // CLI mode: backup uitvoeren zonder authenticatie
    runBackup();
    exit(0);
}

// Web mode: admin-only
handleApiRequest(function ($method, $query, $body) {
    if ($method !== 'POST') return error('Alleen POST wordt ondersteund.');
    $admin = requireAdmin();
    return runBackup((int)$admin['id']);
});

function runBackup(?int $userId = null): array {
    $database = DB_NAME;

    $backupDir = backupDir();
    if (!is_dir($backupDir)) {
        mkdir($backupDir, 0755, true);
    }

    $timestamp = date('Y-m-d_His');
    $filename = "kantoor_dashboard_$timestamp.sql";
    $filepath = $backupDir . '/' . $filename;

    if (findMysqldump() === null) {
        return error('mysqldump niet gevonden. Installeer MySQL client tools.');
    }

    $exitCode = -1;
    $stderr = '';
    $dump = runMysqldump(['--databases', $database, '--routines', '--skip-lock-tables'], $exitCode, $stderr);
    if ($exitCode !== 0 || $dump === null || $dump === '') {
        @unlink($filepath);
        $detail = trim($stderr !== '' ? $stderr : 'exit-code ' . $exitCode);
        error_log('Backup mislukt: ' . $detail);
        logAppError('Backup mislukt: ' . $detail, 'backup');
        return error('Backup mislukt. Controleer de server-log.');
    }
    file_put_contents($filepath, $dump);

    // Comprimeer als zip (indien zip extensie beschikbaar)
    $finalPath = $filepath;
    if (extension_loaded('zip')) {
        $zipPath = $filepath . '.zip';
        $zip = new ZipArchive();
        if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) === true) {
            $zip->addFile($filepath, $filename);
            $zip->close();
            @unlink($filepath);
            $finalPath = $zipPath;
        }
    }

    // Cleanup oude backups (max 30)
    cleanupOldBackups($backupDir);

    $size = filesize($finalPath);
    logAudit(db(), 'backup', 'system', null, "Database backup gemaakt: " . basename($finalPath) . " ($size bytes)", $userId);

    return ok([
        'file' => basename($finalPath),
        'size' => $size,
        'path' => str_replace(dirname(__DIR__), '', $finalPath),
    ]);
}

function cleanupOldBackups(string $dir): void {
    $files = glob($dir . '/kantoor_dashboard_*');
    if ($files === false || count($files) <= 30) return;

    usort($files, fn($a, $b) => filemtime($b) - filemtime($a));
    $toDelete = array_slice($files, 30);
    foreach ($toDelete as $f) {
        @unlink($f);
    }
}
