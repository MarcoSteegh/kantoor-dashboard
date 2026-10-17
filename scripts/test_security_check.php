<?php
declare(strict_types=1);

/**
 * scripts/test_security_check.php — unit-test voor scripts/security-check.php.
 *
 * Gebruik: php scripts/test_security_check.php
 * Exit-code 0 = geslaagd, 1 = minimaal één test gefaald.
 */

require_once __DIR__ . '/../scripts/security-check.php';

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

function checkByName(array $checks, string $needle): ?array {
    foreach ($checks as $c) {
        if (str_contains($c['name'], $needle)) {
            return $c;
        }
    }
    return null;
}

$goodValues = [
    'APP_DEBUG' => 'false',
    'CREDENTIALS_KEY' => str_repeat('a', 64),
    'DB_PASS' => 'SterkWachtwoord123!',
    'BACKUP_DIR' => sys_get_temp_dir(),
    'TRUSTED_PROXY_IPS' => '',
];

$realRoot = realpath(__DIR__ . '/..') ?: __DIR__ . '/..';

echo "== Projectroot: gezonde config ==\n";
$checks = securityChecks($realRoot, $goodValues);
check('alle niet-informatieve checks ok', array_filter($checks, static fn(array $c): bool => !$c['ok']) === []);
check('PHP-versie check aanwezig', checkByName($checks, 'PHP-versie') !== null);

echo "== APP_DEBUG / CREDENTIALS_KEY / DB_PASS ==\n";
$debugOn = $goodValues;
$debugOn['APP_DEBUG'] = 'true';
$checks = securityChecks($realRoot, $debugOn);
check('APP_DEBUG=true faalt', (checkByName($checks, 'APP_DEBUG uit')['ok'] ?? null) === false);

$placeholderKey = $goodValues;
$placeholderKey['CREDENTIALS_KEY'] = 'CHANGE_ME_64_HEX_CHARS_REPLACE_WITH_openssl_rand_hex_-hex_32';
$checks = securityChecks($realRoot, $placeholderKey);
check('CREDENTIALS_KEY placeholder faalt', (checkByName($checks, 'CREDENTIALS_KEY')['ok'] ?? null) === false);

$shortKey = $goodValues;
$shortKey['CREDENTIALS_KEY'] = 'abcd';
$checks = securityChecks($realRoot, $shortKey);
check('CREDENTIALS_KEY te kort faalt', (checkByName($checks, 'CREDENTIALS_KEY')['ok'] ?? null) === false);

$nonHexKey = $goodValues;
$nonHexKey['CREDENTIALS_KEY'] = str_repeat('g', 64);
$checks = securityChecks($realRoot, $nonHexKey);
check('CREDENTIALS_KEY niet-hex faalt', (checkByName($checks, 'CREDENTIALS_KEY')['ok'] ?? null) === false);

$weakPass = $goodValues;
$weakPass['DB_PASS'] = 'CHANGE_ME';
$checks = securityChecks($realRoot, $weakPass);
check('DB_PASS placeholder faalt', (checkByName($checks, 'DB_PASS')['ok'] ?? null) === false);

echo "== Bescherming via .htaccess / web.config ==\n";
$tmpBase = sys_get_temp_dir() . '/kantoor_sec_check_' . getmypid();
$bare = $tmpBase . '/bare';
$protected = $tmpBase . '/protected';
$webOnly = $tmpBase . '/webonly';
foreach ([$bare, $protected, $webOnly] as $dir) {
    if (!is_dir($dir)) {
        mkdir($dir, 0777, true);
    }
}

$checks = securityChecks($bare, $goodValues);
check('zonder .htaccess/web.config faalt bescherming', (checkByName($checks, 'beschermd')['ok'] ?? null) === false);

file_put_contents($protected . '/.htaccess', "<FilesMatch \"\\.env(\\.|$)|\\.(bak|sql|log)$\">\n    Require all denied\n</FilesMatch>\n");
$checks = securityChecks($protected, $goodValues);
check('.htaccess FilesMatch voldoet', (checkByName($checks, 'beschermd')['ok'] ?? null) === true);

file_put_contents($webOnly . '/web.config', '<configuration><system.webServer><security><requestFiltering><fileExtensions>'
    . '<add fileExtension=".env" allowed="false" /><add fileExtension=".bak" allowed="false" />'
    . '<add fileExtension=".sql" allowed="false" /><add fileExtension=".log" allowed="false" />'
    . '</fileExtensions></requestFiltering></security></system.webServer></configuration>');
$checks = securityChecks($webOnly, $goodValues);
check('alleen web.config (IIS) voldoet', (checkByName($checks, 'beschermd')['ok'] ?? null) === true);

echo "== install.php ==\n";
$instDir = $tmpBase . '/install';
mkdir($instDir, 0777, true);
file_put_contents($instDir . '/install.php', '<?php echo "x";');

$checks = securityChecks($instDir, $goodValues);
check('install.php zonder blokkade faalt', (checkByName($checks, 'install.php')['ok'] ?? null) === false);

file_put_contents($instDir . '/.htaccess', "<Files \"install.php\">\n    Require all denied\n</Files>\n");
$checks = securityChecks($instDir, $goodValues);
check('install.php geblokkeerd via .htaccess voldoet', (checkByName($checks, 'install.php')['ok'] ?? null) === true);

unlink($instDir . '/.htaccess');
unlink($instDir . '/install.php');
$checks = securityChecks($instDir, $goodValues);
check('install.php afwezig voldoet', (checkByName($checks, 'install.php')['ok'] ?? null) === true);

echo "== Back-upmap ==\n";
$inside = $goodValues;
$inside['BACKUP_DIR'] = $realRoot . '/backups';
$checks = securityChecks($realRoot, $inside);
check('BACKUP_DIR binnen webroot faalt', (checkByName($checks, 'webroot')['ok'] ?? null) === false);

$outside = $goodValues;
$outside['BACKUP_DIR'] = dirname($realRoot) . '/backups';
$checks = securityChecks($realRoot, $outside);
check('BACKUP_DIR buiten webroot voldoet', (checkByName($checks, 'webroot')['ok'] ?? null) === true);

echo "== Session-cookie flags ==\n";
$noAuth = $goodValues;
$noAuth['BACKUP_DIR'] = $tmpBase . '/b1';
$checks = securityChecks($tmpBase . '/bare', $goodValues);
check('zonder api/auth.php faalt cookie-flags', (checkByName($checks, 'cookie')['ok'] ?? null) === false);
$checks = securityChecks($realRoot, $goodValues);
check('api/auth.php met flags voldoet', (checkByName($checks, 'cookie')['ok'] ?? null) === true);

echo "== TRUSTED_PROXY_IPS is informatief ==\n";
$checks = securityChecks($realRoot, $goodValues);
$proxy = checkByName($checks, 'TRUSTED_PROXY_IPS');
check('TRUSTED_PROXY_IPS is info en ok', ($proxy['ok'] ?? null) === true && ($proxy['severity'] ?? '') === 'info');

echo "== Uploads-map bescherming ==\n";
$checks = securityChecks($realRoot, $goodValues);
check('uploads/ geblokkeerd via .htaccess voldoet', (checkByName($checks, 'uploads/')['ok'] ?? null) === true);

$checks = securityChecks($tmpBase . '/bare', $goodValues);
check('zonder uploads-blokkade faalt', (checkByName($checks, 'uploads/')['ok'] ?? null) === false);

  echo "== Migratiestatus (WWFT/AMLR-module) ==\n";
  // Zonder DB-context blijft de controle informatief: de checklist draait ook
  // lokaal waar nog geen database is, en dat mag geen fout geven.
  $checks = securityChecks($realRoot, $goodValues);
  $mig = checkByName($checks, 'Databasemigratie');
  check('zonder DB-verbinding is de migratiecontrole info, niet fout',
      ($mig['ok'] ?? null) === true && ($mig['severity'] ?? '') === 'info');
  check('zonder DB-verbinding wordt de verwachte versie getoond',
      str_contains((string)($mig['detail'] ?? ''), 'verwacht db_version ='));

  // Met DB-versie: een verouderde database is een kritieke fout met opdracht.
  $expected = 0;
  foreach (glob($realRoot . '/api/migrations/*.sql') ?: [] as $file) {
      if (preg_match('/^(\d+)_/', basename($file), $m)) $expected = max($expected, (int)$m[1]);
  }
  check('verwachte migratieversie > 0', $expected > 0);

  $checks = securityChecks($realRoot, $goodValues + ['DB_VERSION' => 1]);
  $mig = checkByName($checks, 'Databasemigratie');
  check('verse installatie (v1) zonder migraties faalt kritiek',
      ($mig['ok'] ?? null) === false && ($mig['severity'] ?? '') === 'critical');
  check('de foutmelding noemt migrate.php',
      str_contains((string)($mig['detail'] ?? ''), 'migrate.php'));

  $checks = securityChecks($realRoot, $goodValues + ['DB_VERSION' => $expected]);
  $mig = checkByName($checks, 'Databasemigratie');
  check('actuele database voldoet', ($mig['ok'] ?? null) === true);

  $checks = securityChecks($realRoot, $goodValues + ['DB_VERSION' => $expected + 5]);
  $mig = checkByName($checks, 'Databasemigratie');
  check('een nieuwere database dan verwacht is niet fout', ($mig['ok'] ?? null) === true);

  // Opruimen
  foreach ([$bare, $protected, $webOnly, $instDir] as $dir) {
    if (is_dir($dir)) {
        @unlink($dir . '/.htaccess');
        @unlink($dir . '/web.config');
        @unlink($dir . '/install.php');
        rmdir($dir);
    }
}
@rmdir($tmpBase);

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);
