<?php
declare(strict_types=1);
// api/alert-notify.php — push-alerting bij drempels (webhook + e-mail).
// Berekent statusveranderingen tussen opeenvolgende alert-runs en stuurt
// notificaties via geconfigureerde kanalen (.env). De diff- en
// berichtlogica is puur en daarmee eenvoudig unit-testbaar.

require_once __DIR__ . '/config.php';

const ALERT_WEBHOOK_TIMEOUT_S = 10;

/**
 * Bereken statusveranderingen tussen huidige en eerdere alerts.
 *
 * @param array $current   Alerts van healthAlerts(): [['code'=>..,'severity'=>..,'title'=>..], ...]
 * @param array $previous  Map code => ['active'=>bool, 'severity'=>string] (uit alert_state)
 * @return array{new:array, recovered:array, unchanged:array}
 */
function computeAlertChanges(array $current, array $previous): array {
    $byCode = [];
    foreach ($current as $alert) {
        $code = (string)($alert['code'] ?? '');
        if ($code === '') continue;
        $byCode[$code] = $alert;
    }

    $new = [];
    $recovered = [];
    $unchanged = [];
    foreach ($byCode as $code => $alert) {
        $wasActive = !empty($previous[$code]['active']);
        if ($wasActive) {
            $unchanged[] = $alert;
        } else {
            $new[] = $alert;
        }
    }
    foreach ($previous as $code => $state) {
        if (!empty($state['active']) && !isset($byCode[$code])) {
            $recovered[] = [
                'code' => $code,
                'severity' => (string)($state['severity'] ?? 'warning'),
                'title' => $code,
                'detail' => '',
            ];
        }
    }
    return ['new' => $new, 'recovered' => $recovered, 'unchanged' => $unchanged];
}

/** Regel per alert voor in het meldingsbericht. */
function formatAlertList(array $alerts): string {
    $lines = [];
    foreach ($alerts as $a) {
        $sev = ($a['severity'] ?? '') === 'critical' ? 'Kritiek' : 'Waarschuwing';
        $lines[] = '  - [' . $sev . '] ' . (string)($a['title'] ?? $a['code'] ?? '?');
    }
    return implode("\n", $lines);
}

/** Onderwerp voor melding, bijv. "Kantoor-Dashboard: 2 nieuwe waarschuwing(en), 1 hersteld". */
function buildAlertSubject(int $newCount, int $recoveredCount): string {
    $parts = [];
    if ($newCount > 0) $parts[] = $newCount . ' nieuwe waarschuwing(en)';
    if ($recoveredCount > 0) $parts[] = $recoveredCount . ' hersteld';
    return 'Kantoor-Dashboard: ' . ($parts === [] ? 'statuscontrole' : implode(', ', $parts));
}

/** Tekst van de melding (gebruikt als e-mail-body en webhook "text"). */
function buildAlertBody(array $changes, string $host): string {
    $lines = [];
    $lines[] = 'Kantoor-Dashboard statusmelding (' . date('Y-m-d H:i:s') . ')';
    $lines[] = 'Server: ' . $host;
    $lines[] = '';
    if (!empty($changes['new'])) {
        $lines[] = 'Nieuwe problemen:';
        $lines[] = formatAlertList($changes['new']);
        $lines[] = '';
    }
    if (!empty($changes['recovered'])) {
        $lines[] = 'Hersteld:';
        $lines[] = formatAlertList($changes['recovered']);
        $lines[] = '';
    }
    $lines[] = 'Bekijk de volledige status via de Status-knop in het dashboard.';
    return implode("\n", $lines);
}

/**
 * Webhook-payload; generiek JSON-document. "text" is dezelfde tekst als de
 * e-mail, zodat Teams/Slack/Discord/ntfy hem direct kunnen tonen.
 */
function buildWebhookPayload(array $changes, string $host): array {
    return [
        'title' => buildAlertSubject(count($changes['new']), count($changes['recovered'])),
        'text' => buildAlertBody($changes, $host),
        'severity' => $changes['new'] === [] ? 'success' : 'warning',
        'new' => array_map(static fn(array $a): string => (string)($a['code'] ?? ''), $changes['new']),
        'recovered' => array_map(static fn(array $a): string => (string)($a['code'] ?? ''), $changes['recovered']),
        'time' => date('c'),
        'host' => $host,
    ];
}

/** Stuur een HTTP(S) POST met JSON naar de webhook-URL. */
function sendWebhookNotification(string $url, array $payload): bool {
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) return false;
    try {
        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => 'Content-Type: application/json' . "\r\n"
                    . 'Content-Length: ' . strlen($json) . "\r\n",
                'content' => $json,
                'timeout' => ALERT_WEBHOOK_TIMEOUT_S,
                'ignore_errors' => true,
            ],
        ]);
        $response = @file_get_contents($url, false, $context);
        return $response !== false;
    } catch (\Throwable $e) {
        return false;
    }
}

/** Stuur een e-mail via mail() (UTF-8, base64-onderwerp). */
function sendEmailNotification(string $to, string $from, string $subject, string $body): bool {
    $headers = [
        'From: ' . $from,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'X-Mailer: Kantoor-Dashboard',
    ];
    return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers));
}

/**
 * Stuur meldingen via alle geconfigureerde kanalen.
 * @return array<string, bool>  Kanaal => gelukt (leeg als er niets is geconfigureerd)
 */
function notifyAlertChannels(array $changes, string $host): array {
    $results = [];
    $webhookUrl = trim(env('ALERT_WEBHOOK_URL'));
    if ($webhookUrl !== '') {
        $results['webhook'] = sendWebhookNotification($webhookUrl, buildWebhookPayload($changes, $host));
    }
    $emailTo = trim(env('ALERT_EMAIL_TO'));
    if ($emailTo !== '') {
        $from = trim(env('ALERT_EMAIL_FROM')) !== '' ? trim(env('ALERT_EMAIL_FROM')) : 'kantoor-dashboard@localhost';
        $results['email'] = sendEmailNotification(
            $emailTo,
            $from,
            buildAlertSubject(count($changes['new']), count($changes['recovered'])),
            buildAlertBody($changes, $host)
        );
    }
    return $results;
}

/** Masker een e-mailadres voor weergave (bv. j.****@voorbeeld.nl). */
function maskEmail(string $email): string {
    $parts = explode('@', $email, 2);
    $local = $parts[0];
    if ($local !== '' && mb_strlen($local) > 1) {
        $local = mb_substr($local, 0, 1) . str_repeat('*', max(1, mb_strlen($local) - 1));
    }
    return $local . '@' . ($parts[1] ?? '');
}

/**
 * Configuratie + laatste meldingen voor de Status-schermkaart.
 * @return array{webhook:bool, email:bool, email_to:string, notify_recovery:bool, last_notify_at:?string, last_change_at:?string, active:int}
 */
function alertNotifyStatus(PDO $pdo): array {
    $lastNotify = null;
    $lastChange = null;
    $active = 0;
    try {
        $stmt = $pdo->query('SELECT MAX(notified_at) FROM alert_state');
        $v = $stmt->fetchColumn();
        $lastNotify = ($v !== false && $v !== null) ? (string)$v : null;
        $stmt = $pdo->query('SELECT MAX(last_change_at) FROM alert_state');
        $v = $stmt->fetchColumn();
        $lastChange = ($v !== false && $v !== null) ? (string)$v : null;
        $active = (int)$pdo->query('SELECT COUNT(*) FROM alert_state WHERE active = 1')->fetchColumn();
    } catch (\Throwable $e) {
        // alert_state ontbreekt nog (vóór migratie 032)
    }
    $emailTo = trim(env('ALERT_EMAIL_TO'));
    return [
        'webhook' => trim(env('ALERT_WEBHOOK_URL')) !== '',
        'email' => $emailTo !== '',
        'email_to' => $emailTo !== '' ? maskEmail($emailTo) : '',
        'notify_recovery' => filter_var(env('ALERT_NOTIFY_RECOVERY', 'true'), FILTER_VALIDATE_BOOLEAN),
        'last_notify_at' => $lastNotify,
        'last_change_at' => $lastChange,
        'active' => $active,
    ];
}
