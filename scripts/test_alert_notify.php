<?php
declare(strict_types=1);

/**
 * scripts/test_alert_notify.php — unit-test voor api/alert-notify.php
 * (push-alerting: statusdiff, berichtopbouw, webhook-payload, e-mailadres-maskering).
 *
 * Gebruik: php scripts/test_alert_notify.php
 * Exit-code 0 = geslaagd, 1 = minimaal één test gefaald.
 */

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/alert-notify.php';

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
    return array_map(static fn(array $a): string => (string)($a['code'] ?? ''), $alerts);
}

$alertA = ['code' => 'db_down', 'severity' => 'critical', 'title' => 'Database niet bereikbaar', 'detail' => 'x'];
$alertB = ['code' => 'stale_backup', 'severity' => 'warning', 'title' => 'Back-up verouderd', 'detail' => 'y'];

echo "== computeAlertChanges ==\n";
$ch = computeAlertChanges([$alertA], []);
check('nieuwe alert wordt nieuw genoemd', codes($ch['new']) === ['db_down'] && $ch['recovered'] === []);
check('zonder eerdere toestand is niets hersteld of ongewijzigd',
    $ch['recovered'] === [] && $ch['unchanged'] === []);

$ch = computeAlertChanges([$alertA], ['db_down' => ['active' => true, 'severity' => 'critical']]);
check('actieve alert blijft ongewijzigd', codes($ch['unchanged']) === ['db_down'] && $ch['new'] === [] && $ch['recovered'] === []);

$ch = computeAlertChanges([], ['db_down' => ['active' => true, 'severity' => 'critical']]);
check('verdwene alert wordt hersteld genoemd', codes($ch['recovered']) === ['db_down'] && $ch['new'] === []);

$ch = computeAlertChanges([$alertB], ['db_down' => ['active' => true, 'severity' => 'critical']]);
check('verdwene én nieuwe alert worden beiden gezet',
    codes($ch['new']) === ['stale_backup'] && codes($ch['recovered']) === ['db_down']);

$ch = computeAlertChanges([$alertA, $alertB], ['db_down' => ['active' => true, 'severity' => 'critical']]);
check('nieuwe naast ongewijzigde alert', codes($ch['new']) === ['stale_backup'] && codes($ch['unchanged']) === ['db_down']);

$ch = computeAlertChanges([], []);
check('lege invoer geeft lege uitvoer', $ch === ['new' => [], 'recovered' => [], 'unchanged' => []]);

$ch = computeAlertChanges([['severity' => 'warning']], []);
check('alert zonder code wordt overgeslagen', $ch === ['new' => [], 'recovered' => [], 'unchanged' => []]);

$ch = computeAlertChanges([$alertA], ['db_down' => ['active' => false, 'severity' => 'critical']]);
check('inactief opgeslagen alert telt als nieuw', codes($ch['new']) === ['db_down']);

echo "== buildAlertSubject ==\n";
check('onderwerp met alleen nieuwe', buildAlertSubject(2, 0) === 'Kantoor-Dashboard: 2 nieuwe waarschuwing(en)');
check('onderwerp met nieuw én herstel', buildAlertSubject(1, 1) === 'Kantoor-Dashboard: 1 nieuwe waarschuwing(en), 1 hersteld');
check('onderwerp zonder wijzigingen', buildAlertSubject(0, 0) === 'Kantoor-Dashboard: statuscontrole');

echo "== buildAlertBody ==\n";
$body = buildAlertBody(['new' => [$alertA], 'recovered' => [$alertB], 'unchanged' => []], 'KANTOOR-PC');
check('body noemt de server', str_contains($body, 'KANTOOR-PC'));
check('body noemt nieuwe problemen', str_contains($body, 'Nieuwe problemen') && str_contains($body, 'Database niet bereikbaar'));
check('body noemt herstelde zaken', str_contains($body, 'Hersteld:') && str_contains($body, 'Back-up verouderd'));
check('body markeert kritiek', str_contains($body, '[Kritiek]') && str_contains($body, '[Waarschuwing]'));

$bodyOk = buildAlertBody(['new' => [], 'recovered' => [], 'unchanged' => []], 'PC');
check('body zonder wijzigingen bevat geen secties', !str_contains($bodyOk, 'Nieuwe problemen') && !str_contains($bodyOk, 'Hersteld:'));

echo "== buildWebhookPayload ==\n";
$payload = buildWebhookPayload(['new' => [$alertA], 'recovered' => [$alertB], 'unchanged' => []], 'PC');
check('payload heeft de verwachte vorm',
    ($payload['title'] ?? '') === 'Kantoor-Dashboard: 1 nieuwe waarschuwing(en), 1 hersteld'
    && ($payload['severity'] ?? '') === 'warning'
    && ($payload['new'] ?? []) === ['db_down']
    && ($payload['recovered'] ?? []) === ['stale_backup']
    && ($payload['host'] ?? '') === 'PC'
    && str_contains((string)($payload['text'] ?? ''), 'Database niet bereikbaar'));
$payloadOk = buildWebhookPayload(['new' => [], 'recovered' => [$alertB], 'unchanged' => []], 'PC');
check('payload bij alleen herstel is success', ($payloadOk['severity'] ?? '') === 'success' && $payloadOk['new'] === []);

echo "== maskEmail ==\n";
check('e-mail wordt gemaskeerd', maskEmail('jansen@voorbeeld.nl') === 'j*****@voorbeeld.nl');
check('kort lokaal deel blijft kort', maskEmail('p@x.nl') === 'p@x.nl');
check('leeg adres blijft leeg', maskEmail('') === '@');

echo "== sendWebhookNotification (geen netwerk = false) ==\n";
check('ongeldige URL geeft false', sendWebhookNotification('http://', ['text' => 'x']) === false);

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);
