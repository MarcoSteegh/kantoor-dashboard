<?php
declare(strict_types=1);
// api/backup.php — Handmatige database backup (admin-only)
// GET: voer backup uit en download het bestand
// Gebruik:/api/backup.php of schedule via cron/Task Scheduler

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/config.php';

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
    $host = DB_HOST;
    $port = DB_PORT;
    $database = DB_NAME;
    $user = DB_USER;
    $pass = DB_PASS;

    $backupDir = dirname(__DIR__) . '/backups';
    if (!is_dir($backupDir)) {
        mkdir($backupDir, 0755, true);
    }

    $timestamp = date('Y-m-d_His');
    $filename = "kantoor_dashboard_$timestamp.sql";
    $filepath = $backupDir . '/' . $filename;

    // Zoek mysqldump
    $mysqldump = findMysqldump();
    if ($mysqldump === null) {
        return error('mysqldump niet gevonden. Installeer MySQL client tools.');
    }

    // Gebruik temp config bestand om wachtwoord niet te lekken
    $tempCnf = tempnam(sys_get_temp_dir(), 'kantoor_backup_');
    file_put_contents($tempCnf, "[client]\nuser=\"$user\"\npassword=\"$pass\"\n");

    try {
        $cmd = sprintf(
            '%s --defaults-extra-file="%s" -h %s -P %s --databases %s --routines --skip-lock-tables > "%s" 2>&1',
            escapeshellcmd($mysqldump),
            escapeshellarg($tempCnf),
            escapeshellarg($host),
            escapeshellarg($port),
            escapeshellarg($database),
            escapeshellarg($filepath)
        );

        exec($cmd, $output, $exitCode);

        if ($exitCode !== 0) {
            @unlink($filepath);
            error_log('Backup mislukt: ' . implode("\n", $output));
            logAppError('Backup mislukt: ' . implode(' | ', $output), 'backup');
            return error('Backup mislukt. Controleer de server-log.');
        }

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
    } finally {
        @unlink($tempCnf);
    }
}

function findMysqldump(): ?string {
    // Zoek via PATH
    $result = shell_exec('where mysqldump 2>nul');
    if ($result !== null && trim($result) !== '') {
        return trim(explode("\n", $result)[0]);
    }

    // Standaard XAMPP pad
    $xampMysql = 'C:\\xampp\\mysql\\bin\\mysqldump.exe';
    if (file_exists($xampMysql)) return $xampMysql;

    // Linux/Mac standaard paden
    $linuxPaths = ['/usr/bin/mysqldump', '/usr/local/bin/mysqldump', '/opt/homebrew/bin/mysqldump'];
    foreach ($linuxPaths as $p) {
        if (file_exists($p)) return $p;
    }

    return null;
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
