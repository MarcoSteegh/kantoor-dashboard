<?php
declare(strict_types=1);

/**
 * scripts/test_backup_status.php — unit-test voor api/backup-status.php.
 *
 * Gebruik: php scripts/test_backup_status.php
 * Exit-code 0 = geslaagd, 1 = minimaal één test gefaald.
 * Opgenomen in de validatievolgorde (zie PLAN.md).
 */

require_once __DIR__ . '/../api/backup-status.php';

$failures = 0;

function check(string $name, bool $condition, string $detail = ''): void {
    global $failures;
    if ($condition) {
        echo "  [OK]   $name\n";
        return;
    }
    $failures++;
    echo "  [FAIL] $name" . ($detail !== '' ? " — $detail" : '') . "\n";
}

$dir = sys_get_temp_dir() . '/kantoor_backup_status_' . getmypid() . '_' . bin2hex(random_bytes(3));
@mkdir($dir, 0777, true);

echo "== Lege map ==\n";
$s = backupStatus($dir);
check('lege map: exists=false', $s['exists'] === false);
check('lege map: latest=null', $s['latest'] === null);
check('lege map: leeftijd=null', $s['latest_age_hours'] === null);
check('lege map: restore.ran=false', $s['restore']['ran'] === false);
check('lege map: restore.ok=null', $s['restore']['ok'] === null);

echo "== Alleen niet-back-up bestanden ==\n";
file_put_contents($dir . '/readme.txt', 'x');
file_put_contents($dir . '/not-a-backup.sql', 'x');
$s = backupStatus($dir);
check('vreemde bestanden tellen niet als back-up', $s['exists'] === false && $s['latest'] === null);

echo "== Back-upbestanden met verschillende leeftijden ==\n";
$old = $dir . '/kantoor_dashboard_2026-01-01_000000.sql.zip';
file_put_contents($old, 'old');
touch($old, time() - 10 * 86400);
$fresh = $dir . '/kantoor_dashboard_2026-08-13_060000.sql';
file_put_contents($fresh, 'fresh');
touch($fresh, time() - 3600);

$s = backupStatus($dir);
check('nieuwste back-up wordt gekozen', $s['latest'] === 'kantoor_dashboard_2026-08-13_060000.sql');
check('exists=true bij aanwezig bestand', $s['exists'] === true);
check('leeftijd is ~1 uur', $s['latest_age_hours'] !== null && $s['latest_age_hours'] >= 0.9 && $s['latest_age_hours'] <= 1.2);
check('grootte in bytes', $s['size'] === 5);

echo "== Restore-testresultaat ==\n";
file_put_contents(
    $dir . '/' . RESTORE_TEST_FILE,
    json_encode(['ok' => true, 'last_run' => '2026-08-13T06:00:00+02:00', 'detail' => 'Herstel geslaagd: 42 tabellen'])
);
$s = backupStatus($dir);
check('restore-test gelezen (ran=true)', $s['restore']['ran'] === true);
check('restore-test ok=true', $s['restore']['ok'] === true);
check('restore-test last_run gelezen', $s['restore']['last_run'] === '2026-08-13T06:00:00+02:00');
check('restore-test detail gelezen', $s['restore']['detail'] === 'Herstel geslaagd: 42 tabellen');

echo "== Onleesbaar restore-testresultaat ==\n";
file_put_contents($dir . '/' . RESTORE_TEST_FILE, '{geen geldige json');
$s = backupStatus($dir);
check('onleesbare restore-test gemarkeerd', $s['restore']['ran'] === true && $s['restore']['ok'] === null);

echo "== BackupDir() ==\n";
check('backupDir() is niet leeg', backupDir() !== '');

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);
