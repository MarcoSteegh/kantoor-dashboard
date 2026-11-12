<?php
declare(strict_types=1);
// api/health.php — statusoverzicht (alleen beheerders): DB, migraties,
// omgeving, foutenlogboek (app_log), actieve sessies en laatste activiteit.

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/health-collect.php';
require_once __DIR__ . '/health-alerts.php';
require_once __DIR__ . '/alert-notify.php';
require_once __DIR__ . '/deadline-mail.php';

handleApiRequest(function($method) {
    if ($method !== 'GET') return error('Methode niet toegestaan.');
    requireAdmin();

    $health = collectHealthData(db(), true);
    $health['alerts'] = healthAlerts($health);
    $health['notify'] = alertNotifyStatus(db());
    $health['deadline_mail'] = deadlineMailStatus(db());
// Simplicate-verbinding (optioneel; alleen als .env is ingesteld).
// Gecached voor 60 s om herhaalde externe calls bij het openen van het
// Status-scherm te voorkomen; timeout is kort (5 s) zodat een trage of
// onbereikbare Simplicate-API de pagina niet blokkeert.
$cacheFile = sys_get_temp_dir() . '/kantoor_simplicate_health.cache';
$cacheTtl = 60;
$simplicateCached = null;
if (is_file($cacheFile)) {
    $raw = @file_get_contents($cacheFile);
    $decoded = $raw !== false ? json_decode($raw, true) : null;
    if (is_array($decoded) && isset($decoded['ts'], $decoded['data']) && (time() - (int)$decoded['ts']) < $cacheTtl) {
        $simplicateCached = $decoded['data'];
    }
}
if ($simplicateCached !== null) {
    $health['simplicate'] = $simplicateCached;
} else {
    try {
        require_once __DIR__ . '/Simplicate.php';
        $simplicate = Simplicate::fromEnv();
        $simplicateResult = $simplicate->getPersons(null, 1, 0, 5);
        $simplicateData = [
            'ok' => $simplicateResult['ok'],
            'message' => $simplicateResult['ok'] ? 'OK' : ($simplicateResult['error'] ?? 'onbekend'),
        ];
        $health['simplicate'] = $simplicateData;
        @file_put_contents($cacheFile, json_encode(['ts' => time(), 'data' => $simplicateData]));
    } catch (\Throwable $e) {
        $health['simplicate'] = ['ok' => false, 'message' => $e->getMessage()];
    }
}
    return ok($health);
});
