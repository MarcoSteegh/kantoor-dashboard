<?php
declare(strict_types=1);
// api/mysqldump.php — centrale mysqldump-hulp voor de back-ups van
// scripts/migrate.php, update.php en api/backup.php.
//
// Let op Windows/MariaDB: de optie `--defaults-file` MOET als allereerste
// optie staan (vóór -h/-P/-u), anders faalt de client met "unknown variable".
// Daarom wordt proc_open met een argument-array gebruikt (geen cmd.exe-quoting)
// en krijgt het wachtwoord een temp .cnf-bestand mee (niet op de commandoregel).

require_once __DIR__ . '/config.php';

/** Zoek een mysqldump-binary (PATH, XAMPP of standaard Linux-paden). */
function findMysqldump(): ?string {
    $output = [];
    $code = 1;
    if (PHP_OS_FAMILY === 'Windows') {
        exec('where mysqldump 2>nul', $output, $code);
    } else {
        exec('command -v mysqldump 2>/dev/null', $output, $code);
    }
    if ($code === 0 && trim($output[0] ?? '') !== '') {
        return trim($output[0]);
    }

    $fallbacks = [
        'C:\xampp\mysql\bin\mysqldump.exe',
        '/usr/bin/mysqldump',
        '/usr/local/bin/mysqldump',
        '/opt/homebrew/bin/mysqldump',
    ];
    foreach ($fallbacks as $bin) {
        if (file_exists($bin)) return $bin;
    }
    return null;
}

/**
 * Draai mysqldump tegen de geconfigureerde database en retourneer de dump.
 *
 * @param string[] $extraArgs Opties ná de standaard connectie-opties,
 *                            bijv. ['--no-tablespaces', DB_NAME].
 * @param int $exitCode  Exit-code van mysqldump (per referentie).
 * @param-out int $exitCode
 * @param string|null $stderr Stderr-uitvoer (per referentie).
 * @param-out string $stderr
 * @return string|null De dump (stdout), of null bij fout.
 */
function runMysqldump(array $extraArgs, int &$exitCode, ?string &$stderr = null): ?string {
    $exitCode = -1;
    $stderr = '';
    $mysqldump = findMysqldump();
    if ($mysqldump === null) {
        $stderr = 'mysqldump niet gevonden.';
        return null;
    }

    $args = [$mysqldump];
    $tempCnf = null;
    if (DB_PASS !== '') {
        $tempCnf = str_replace('\\', '/', sys_get_temp_dir() . '/kantoor_mysqldump_' . uniqid() . '.cnf');
        file_put_contents($tempCnf, "[client]\nuser=\"" . DB_USER . "\"\npassword=\"" . DB_PASS . "\"\n");
        $args[] = '--defaults-file=' . $tempCnf;
    }
    $args = array_merge($args, ['-h', DB_HOST, '-P', (string)DB_PORT, '-u', DB_USER], $extraArgs);

    $pipes = [];
    $proc = proc_open($args, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($proc)) {
        if ($tempCnf !== null) @unlink($tempCnf);
        $stderr = 'proc_open mislukt.';
        return null;
    }

    $stdout = stream_get_contents($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $exitCode = proc_close($proc);
    if ($tempCnf !== null) @unlink($tempCnf);

    if ($stdout === false) $stdout = '';
    $stderr = trim($err !== false ? $err : '');
    return $stdout;
}
