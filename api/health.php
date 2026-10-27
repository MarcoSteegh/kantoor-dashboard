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
// Simplicate-verbinding (optioneel; alleen als .env is ingesteld)
try {
    require_once __DIR__ . '/Simplicate.php';
    $simplicate = Simplicate::fromEnv();
    $simplicateResult = $simplicate->getAllPersons(null, 1, 0);
    $health['simplicate'] = [
        'ok' => $simplicateResult['ok'],
        'message' => $simplicateResult['ok'] ? 'OK' : ($simplicateResult['error'] ?? 'onbekend'),
    ];
} catch (\Throwable $e) {
    $health['simplicate'] = ['ok' => false, 'message' => $e->getMessage()];
}
    return ok($health);
});
