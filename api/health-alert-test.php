<?php
declare(strict_types=1);
// api/health-alert-test.php — stuur een testmelding via de geconfigureerde
// kanalen om de alert-configuratie te verifiëren (alleen beheerders).

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/alert-notify.php';

handleApiRequest(function($method) {
    if ($method !== 'POST') return error('Methode niet toegestaan.');
    requireAdmin();

    $host = trim((string)($_SERVER['HTTP_HOST'] ?? gethostname()));
    $changes = [
        'new' => [[
            'code' => 'test',
            'severity' => 'warning',
            'title' => 'Testmelding',
            'detail' => 'Kantoor-Dashboard testmelding vanuit het Status-scherm.',
        ]],
        'recovered' => [],
        'unchanged' => [],
    ];
    $results = notifyAlertChannels($changes, $host);
    if ($results === []) {
        return error('Geen notificatiekanaal geconfigureerd. Stel ALERT_WEBHOOK_URL of ALERT_EMAIL_TO in (.env).');
    }
    logAudit(db(), 'test', 'alert', null, 'Testmelding verstuurd: ' . json_encode($results, JSON_UNESCAPED_UNICODE));
    $allOk = !in_array(false, array_values($results), true);
    if (!$allOk) {
        return error('Testmelding (gedeeltelijk) mislukt: ' . json_encode($results, JSON_UNESCAPED_UNICODE));
    }
    return ok(['channels' => $results]);
});
