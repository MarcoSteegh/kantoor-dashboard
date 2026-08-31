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
    return ok($health);
});
