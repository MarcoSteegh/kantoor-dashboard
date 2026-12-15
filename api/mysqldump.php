<?php
declare(strict_types=1);
// api/mysqldump.php — centrale mariadb-dump/mysqldump-hulp voor de back-ups van
// scripts/migrate.php, update.php en api/backup.php.
//
// Let op Windows/MariaDB: de optie `--defaults-file` MOET als allereerste
// optie staan (vóór -h/-P/-u), anders faalt de client met "unknown variable".
// Daarom wordt proc_open met een argument-array gebruikt (geen cmd.exe-quoting)
// en krijgt het wachtwoord een temp .cnf-bestand mee (niet op de commandoregel).

require_once __DIR__ . '/config.php';

/** Zoek een mariadb-dump of mysqldump-binary (PATH, MariaDB Program Files, XAMPP of Linux-paden). */
function findMysqldump(): ?string {
    if (function_exists('exec')) {
        $commands = ['mariadb-dump', 'mysqldump'];
        foreach ($commands as $cmd) {
            $output = [];
            $code = 1;
            if (PHP_OS_FAMILY === 'Windows') {
                exec('where ' . escapeshellarg($cmd) . ' 2>nul', $output, $code);
            } else {
                exec('command -v ' . escapeshellarg($cmd) . ' 2>/dev/null', $output, $code);
            }
            if ($code === 0 && trim($output[0] ?? '') !== '') {
                return trim($output[0]);
            }
        }
    }

    if (PHP_OS_FAMILY === 'Windows') {
        $winGlobs = [
            'C:\Program Files\MariaDB*\bin\mariadb-dump.exe',
            'C:\Program Files\MariaDB*\bin\mysqldump.exe',
            'C:\Program Files (x86)\MariaDB*\bin\mariadb-dump.exe',
            'C:\Program Files (x86)\MariaDB*\bin\mysqldump.exe',
        ];
        foreach ($winGlobs as $pattern) {
            $matches = glob($pattern);
            if ($matches !== false && $matches !== []) {
                // Numeriek sorteren: 11.10 is nieuwer dan 11.4.
                usort($matches, static function (string $a, string $b): int {
                    $versionOf = static fn(string $path): string =>
                        preg_match('/(\d+(?:\.\d+)+)/', $path, $m) ? $m[1] : '0.0';
                    return version_compare($versionOf($b), $versionOf($a));
                });
                return $matches[0];
            }
        }
    }

    $fallbacks = [
        'C:\xampp\mysql\bin\mariadb-dump.exe',
        'C:\xampp\mysql\bin\mysqldump.exe',
        '/usr/bin/mariadb-dump',
        '/usr/bin/mysqldump',
        '/usr/local/bin/mariadb-dump',
        '/usr/local/bin/mysqldump',
        '/opt/homebrew/bin/mariadb-dump',
        '/opt/homebrew/bin/mysqldump',
    ];
    foreach ($fallbacks as $bin) {
        if (file_exists($bin)) return $bin;
    }
    return null;
}

/**
 * Draai mariadb-dump/mysqldump tegen de geconfigureerde database en retourneer de dump.
 *
 * @param string[] $extraArgs Opties ná de standaard connectie-opties,
 *                            bijv. ['--no-tablespaces', DB_NAME].
 * @param int $exitCode  Exit-code van de dump (per referentie).
 * @param-out int $exitCode
 * @param string|null $stderr Stderr-uitvoer (per referentie).
 * @param-out string $stderr
 * @return string|null De dump (stdout), of null bij fout.
 */
function runMysqldump(array $extraArgs, int &$exitCode, ?string &$stderr = null): ?string {
    $exitCode = -1;
    $stderr = '';
    if (!function_exists('proc_open')) {
        $stderr = 'proc_open is uitgeschakeld in php.ini.';
        return null;
    }
    $mysqldump = findMysqldump();
    if ($mysqldump === null) {
        $stderr = 'mariadb-dump / mysqldump niet gevonden.';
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
