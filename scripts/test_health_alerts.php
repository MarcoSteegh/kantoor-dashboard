<?php
declare(strict_types=1);

/**
 * scripts/test_health_alerts.php — unit-test voor api/health-alerts.php.
 *
 * Gebruik: php scripts/test_health_alerts.php
 * Exit-code 0 = geslaagd, 1 = minimaal één test gefaald.
 * Opgenomen in de validatievolgorde (zie PLAN.md).
 */

require_once __DIR__ . '/../api/health-alerts.php';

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

function codes(array $alerts): array {
    return array_column($alerts, 'code');
}

echo "== Gezonde omgeving: geen alerts ==\n";
$healthy = [
    'db' => ['ok' => true, 'pending' => []],
    'credential_key_set' => true,
    'debug' => false,
    'https' => true,
    'loopback' => false,
    'proxy_headers' => false,
    'proxy_trusted' => false,
    'requests' => [
        'total' => 10,
        'avg_duration_ms' => 120,
        'max_duration_ms' => 900,
        'by_endpoint' => [
            ['endpoint' => 'GET /api/dossiers.php', 'count' => 8, 'avg_duration_ms' => 100],
        ],
    ],
    'errors' => ['last_24h' => 2],
    'backup' => [
        'dir' => '/backups',
        'exists' => true,
        'latest' => 'kantoor_dashboard_2026-08-13_060000.sql.zip',
        'latest_age_hours' => 2.0,
        'size' => 1024,
        'last_failed' => false,
        'last_failed_at' => null,
        'restore' => ['ran' => true, 'ok' => true, 'last_run' => date('c', time() - 3600), 'detail' => 'ok'],
    ],
];
$alerts = healthAlerts($healthy);
check('gezonde omgeving levert geen alerts', $alerts === []);

echo "== Kritiek: database en CREDENTIALS_KEY ==\n";
$bad = $healthy;
$bad['db']['ok'] = false;
$alerts = healthAlerts($bad);
check('db_down bij niet-bereikbare database', in_array('db_down', codes($alerts), true));

$noKey = $healthy;
$noKey['credential_key_set'] = false;
$alerts = healthAlerts($noKey);
check('credentials_key_missing zonder CREDENTIALS_KEY', in_array('credentials_key_missing', codes($alerts), true));

echo "== Waarschuwing: transportbeveiliging ==\n";
$plainHttp = $healthy;
$plainHttp['https'] = false;
$alerts = healthAlerts($plainHttp);
check('https_disabled over onversleuteld HTTP', in_array('https_disabled', codes($alerts), true));

$loopback = $healthy;
$loopback['https'] = false;
$loopback['loopback'] = true;
$alerts = healthAlerts($loopback);
check('geen https_disabled voor loopback-verkeer', !in_array('https_disabled', codes($alerts), true));

$httpsOn = $healthy;
$httpsOn['https'] = true;
check('geen https_disabled met HTTPS', !in_array('https_disabled', codes(healthAlerts($httpsOn)), true));

$untrustedProxy = $healthy;
$untrustedProxy['proxy_headers'] = true;
$untrustedProxy['proxy_trusted'] = false;
$alerts = healthAlerts($untrustedProxy);
check('proxy_untrusted bij headers zonder TRUSTED_PROXY_IPS', in_array('proxy_untrusted', codes($alerts), true));

$trustedProxy = $healthy;
$trustedProxy['proxy_headers'] = true;
$trustedProxy['proxy_trusted'] = true;
$alerts = healthAlerts($trustedProxy);
check('geen proxy_untrusted bij vertrouwde proxy', !in_array('proxy_untrusted', codes($alerts), true));

$noProxyHeaders = $healthy;
$noProxyHeaders['proxy_headers'] = false;
check('geen proxy_untrusted zonder forwarded-headers', !in_array('proxy_untrusted', codes(healthAlerts($noProxyHeaders)), true));

echo "== Waarschuwing: omgeving ==\n";
$debug = $healthy;
$debug['debug'] = true;
$alerts = healthAlerts($debug);
check('debug_enabled bij APP_DEBUG', in_array('debug_enabled', codes($alerts), true));

$pending = $healthy;
$pending['db']['pending'] = [['version' => 30, 'name' => 'testmigratie']];
$alerts = healthAlerts($pending);
$detail = '';
foreach ($alerts as $a) {
    if ($a['code'] === 'pending_migrations') {
        $detail = $a['detail'];
    }
}
check('pending_migrations bij openstaande migraties', in_array('pending_migrations', codes($alerts), true));
check('pending_migrations noemt v30', str_contains($detail, 'v30'));

echo "== Waarschuwing: response-tijd drempels ==\n";
$slow = $healthy;
$slow['requests']['avg_duration_ms'] = 1500;
$alerts = healthAlerts($slow);
check('slow_avg_response boven avg-drempel', in_array('slow_avg_response', codes($alerts), true));

$slowMax = $healthy;
$slowMax['requests']['max_duration_ms'] = 8000;
$alerts = healthAlerts($slowMax);
check('slow_max_response boven max-drempel', in_array('slow_max_response', codes($alerts), true));

$slowEp = $healthy;
$slowEp['requests']['by_endpoint'] = [
    ['endpoint' => 'GET /api/search.php', 'count' => 3, 'avg_duration_ms' => 1200],
];
$alerts = healthAlerts($slowEp);
$detail = '';
foreach ($alerts as $a) {
    if ($a['code'] === 'slow_endpoint') {
        $detail = $a['detail'];
    }
}
check('slow_endpoint per trage endpoint', in_array('slow_endpoint', codes($alerts), true));
check('slow_endpoint noemt de endpoint', str_contains($detail, 'GET /api/search.php'));

$longJobs = $healthy;
$longJobs['requests']['by_endpoint'] = [
    ['endpoint' => 'POST /kantoor-dashboard/api/sync.php', 'count' => 1, 'avg_duration_ms' => 1170],
    ['endpoint' => 'POST /kantoor-dashboard/api/backup.php', 'count' => 1, 'avg_duration_ms' => 9000],
];
$alerts = healthAlerts($longJobs);
check('geen slow_endpoint voor bekende langlopende jobs (sync/backup)', !in_array('slow_endpoint', codes($alerts), true));

$longJobsPlusSlow = $longJobs;
$longJobsPlusSlow['requests']['by_endpoint'][] = ['endpoint' => 'GET /api/search.php', 'count' => 3, 'avg_duration_ms' => 1200];
$alerts = healthAlerts($longJobsPlusSlow);
check('langlopende jobs uitgesloten, andere trage endpoints blijven alerten',
    !in_array('slow_endpoint', codes(healthAlerts($longJobs)), true)
    && in_array('slow_endpoint', codes($alerts), true));

echo "== Waarschuwing: foutentelling ==\n";
$err = $healthy;
$err['errors']['last_24h'] = 7;
$alerts = healthAlerts($err);
check('many_errors boven foutendrempel', in_array('many_errors', codes($alerts), true));

$okErrs = $healthy;
$okErrs['errors']['last_24h'] = 4;
check('geen many_errors onder drempel', !in_array('many_errors', codes(healthAlerts($okErrs)), true));

echo "== Waarschuwing: database-back-ups ==\n";
$withBackup = $healthy;
$withBackup['backup'] = [
    'dir' => '/backups',
    'exists' => true,
    'latest' => 'kantoor_dashboard_2026-08-13_060000.sql.zip',
    'latest_age_hours' => 2.0,
    'size' => 1024,
    'last_failed' => false,
    'last_failed_at' => null,
    'restore' => ['ran' => true, 'ok' => true, 'last_run' => date('c', time() - 3600), 'detail' => 'ok'],
];
$alerts = healthAlerts($withBackup);
check('verse back-up + geslaagde restore-test levert geen back-up-alerts',
    !in_array('no_backup', codes($alerts), true) && !in_array('stale_backup', codes($alerts), true)
    && !in_array('backup_failed', codes($alerts), true) && !in_array('restore_test_missing', codes($alerts), true)
    && !in_array('restore_test_failed', codes($alerts), true));

$noBackup = $healthy;
$noBackup['backup'] = ['dir' => '/backups', 'exists' => false];
$alerts = healthAlerts($noBackup);
check('no_backup zonder back-upbestand', in_array('no_backup', codes($alerts), true));

$stale = $withBackup;
$stale['backup']['latest_age_hours'] = 72;
$alerts = healthAlerts($stale);
check('stale_backup bij verouderde back-up', in_array('stale_backup', codes($alerts), true));

$failed = $withBackup;
$failed['backup']['last_failed'] = true;
$failed['backup']['last_failed_at'] = '2026-08-12 09:00:00';
$alerts = healthAlerts($failed);
check('backup_failed bij mislukte poging', in_array('backup_failed', codes($alerts), true));

$restoreFail = $withBackup;
$restoreFail['backup']['restore'] = ['ran' => true, 'ok' => false, 'last_run' => date('c', time() - 3600), 'detail' => 'Importeren backup mislukt'];
$alerts = healthAlerts($restoreFail);
check('restore_test_failed bij mislukte restore-test', in_array('restore_test_failed', codes($alerts), true));

$restoreMissing = $withBackup;
$restoreMissing['backup']['restore'] = ['ran' => false, 'ok' => null, 'last_run' => null, 'detail' => null];
$alerts = healthAlerts($restoreMissing);
check('restore_test_missing als de test nog nooit liep', in_array('restore_test_missing', codes($alerts), true));

$restoreStale = $withBackup;
$restoreStale['backup']['restore'] = ['ran' => true, 'ok' => true, 'last_run' => date('c', time() - 300 * 3600), 'detail' => 'ok'];
$alerts = healthAlerts($restoreStale);
check('restore_test_stale bij oude geslaagde test', in_array('restore_test_stale', codes($alerts), true));
check('restore_test_stale niet bij recente test', !in_array('restore_test_stale', codes(healthAlerts($withBackup)), true));

echo "== Alert-vorm ==\n";
$one = healthAlerts($slowMax);
$shape = count($one) === 1
    && ($one[0]['severity'] ?? '') === 'warning'
    && ($one[0]['code'] ?? '') === 'slow_max_response'
    && ($one[0]['title'] ?? '') !== ''
    && ($one[0]['detail'] ?? '') !== '';
check('alert heeft severity/code/title/detail', $shape);

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);
