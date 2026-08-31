<?php
declare(strict_types=1);

/**
 * Geplande alert-controle (CLI-versie).
 *
 * Verzamelt dezelfde health-data als het Status-scherm, berekent de
 * drempel-alerts en stuurt bij statusveranderingen (nieuw of hersteld) een
 * melding via de geconfigureerde kanalen (ALERT_WEBHOOK_URL / ALERT_EMAIL_TO).
 * De laatste toestand wordt bewaard in alert_state, zodat alleen echte
 * veranderingen worden gemeld en er geen spam per run ontstaat.
 *
 * Gebruik:
 *   php api/alert-cron.php            —normale controle
 *   php api/alert-cron.php --force    —stuur de huidige toestand als melding
 *   php api/alert-cron.php --dry-run  —deadline-mails alleen berekenen (niets versturen)
 *
 * Plan in via Windows Task Scheduler:
 *   Programma: C:\xampp\php\php.exe
 *   Argument:  C:\xampp\htdocs\kantoor-dashboard\api\alert-cron.php
 *   Trigger:   Elke 10 minuten
 *
 * Naast de alert-meldingen stuurt de run ook de dagelijkse deadline-overzichten
 * per medewerker (api/deadline-mail.php) — maximaal 1 e-mail per gebruiker per
 * dag. Aan/uit via DEADLINE_EMAIL_ENABLED in .env.
 *
 * Exit-code 0 = verwerking gelukt (alerts mogen bestaan), 1 = fout.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Dit script kan alleen via de command line worden uitgevoerd.');
}

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/health-collect.php';
require_once __DIR__ . '/health-alerts.php';
require_once __DIR__ . '/alert-notify.php';
require_once __DIR__ . '/deadline-mail.php';
require_once __DIR__ . '/log.php';

echo "=== Kantoor-Dashboard alert-controle ===\n";
echo "Tijd: " . date('Y-m-d H:i:s') . "\n\n";

$force = in_array('--force', $argv ?? []);
$dryRun = in_array('--dry-run', $argv ?? []);
$host = gethostname();
$now = date('Y-m-d H:i:s');

// DB niet bereikbaar: dit is zelf een kritieke situatie. Meld direct (de
// state-tabel kan dan niet worden bijgewerkt, dus dit herhaalt zich tot de
// database weer werkt — gewenst bij een uitgevallen database).
try {
    $pdo = db();
} catch (\Throwable $e) {
    echo "FOUT: database niet bereikbaar — " . $e->getMessage() . "\n";
    $results = notifyAlertChannels([
        'new' => [[
            'code' => 'db_down',
            'severity' => 'critical',
            'title' => 'Database niet bereikbaar',
            'detail' => 'De alert-controle kon geen verbinding maken: ' . $e->getMessage(),
        ]],
        'recovered' => [],
        'unchanged' => [],
    ], $host);
    echo "Meldingen verstuurd: " . ($results === [] ? 'geen kanalen geconfigureerd' : json_encode($results)) . "\n";
    logAppError('Alert-controle: DB niet bereikbaar: ' . $e->getMessage(), 'alert');
    exit(1);
}

// Dagelijkse deadline-overzichten per medewerker (maximaal 1x per dag; --force
// negeert de daglimiet, --dry-run stuurt niets).
$deadlineResult = runDeadlineMail($pdo, $force, $dryRun);
echo "\n" . describeDeadlineMailResult($deadlineResult) . "\n\n";

$health = collectHealthData($pdo, false);
$alerts = healthAlerts($health);

// Eerdere toestand inlezen.
$previous = [];
try {
    $rows = $pdo->query('SELECT code, severity, active FROM alert_state')->fetchAll();
    foreach ($rows as $row) {
        $previous[(string)$row['code']] = [
            'active' => (int)$row['active'] === 1,
            'severity' => (string)$row['severity'],
        ];
    }
} catch (\Throwable $e) {
    // alert_state ontbreekt nog (vóór migratie 032): dan is alles 'nieuw'.
    logAppError('Alert-controle: alert_state niet beschikbaar: ' . $e->getMessage(), 'alert');
}

$changes = computeAlertChanges($alerts, $previous);
echo 'Alerts actief: ' . count($alerts)
    . ' (nieuw: ' . count($changes['new'])
    . ', hersteld: ' . count($changes['recovered'])
    . ', ongewijzigd: ' . count($changes['unchanged']) . ")\n";

// Huidige toestand bewaren (actieve codes; last_change_at blijft staan als de
// alert al actief was en wordt ververst bij een statusovergang). Als de
// state-tabel (nog) niet bestaat, blijven melden — dan geldt elke run als nieuw.
$statePersisted = true;
try {
    $seen = [];
    foreach ($alerts as $a) {
        $code = $a['code'];
        if ($code === '') continue;
        $seen[$code] = true;
        $stmt = $pdo->prepare(
            'INSERT INTO alert_state (code, severity, active, last_change_at, notified_at)
             VALUES (?, ?, 1, ?, NULL)
             ON DUPLICATE KEY UPDATE
               severity = VALUES(severity),
               active = 1,
               last_change_at = IF(active = 1, last_change_at, VALUES(last_change_at))'
        );
        $stmt->execute([$code, $a['severity'], $now]);
    }

    // Herstelde alerts deactiveren.
    foreach ($changes['recovered'] as $r) {
        $stmt = $pdo->prepare('UPDATE alert_state SET active = 0, last_change_at = ? WHERE code = ?');
        $stmt->execute([$now, (string)$r['code']]);
    }
} catch (\Throwable $e) {
    $statePersisted = false;
    logAppError('Alert-controle: alert_state niet beschrijfbaar: ' . $e->getMessage(), 'alert');
    echo 'WAARSCHUWING: alert_state niet beschrijfbaar (' . $e->getMessage() . ') — alles wordt als nieuw gemeld.' . "\n";
}

// Bepalen of er wordt gemeld: nieuwe alerts altijd; herstel alleen als
// ALERT_NOTIFY_RECOVERY aan staat; --force stuurt de huidige toestand.
$notifyRecovery = filter_var(env('ALERT_NOTIFY_RECOVERY', 'true'), FILTER_VALIDATE_BOOLEAN);
$hasNew = $changes['new'] !== [];
$hasRecovered = $notifyRecovery && $changes['recovered'] !== [];

if ($force) {
    $changesForNotify = ['new' => $alerts, 'recovered' => $changes['recovered'], 'unchanged' => []];
} else {
    $changesForNotify = $changes;
}

if (!$hasNew && !$hasRecovered && !$force) {
    echo "Geen statusveranderingen — geen melding verstuurd.\n";
    exit(0);
}

$results = notifyAlertChannels($changesForNotify, $host);
if ($results === []) {
    echo "WAARSCHUWING: geen notificatiekanaal geconfigureerd (ALERT_WEBHOOK_URL of ALERT_EMAIL_TO).\n";
    exit(0);
}

foreach ($results as $channel => $sent) {
    echo ($sent ? "[OK]   " : "[FAIL] ") . ucfirst((string)$channel) . " melding verstuurd\n";
    if (!$sent) {
        logAppError('Alert-melding mislukt via ' . $channel . '.', 'alert');
    }
}

// Meldingstijdstip vastleggen voor de nieuw gemelde (en herstelde) codes.
$notifiedCodes = [];
foreach (array_merge($changesForNotify['new'], $changesForNotify['recovered']) as $a) {
    $code = (string)($a['code'] ?? '');
    if ($code !== '') $notifiedCodes[] = $code;
}
if ($statePersisted && $notifiedCodes !== []) {
    try {
        $in = implode(',', array_fill(0, count($notifiedCodes), '?'));
        $stmt = $pdo->prepare("UPDATE alert_state SET notified_at = ? WHERE code IN ($in)");
        $stmt->execute(array_merge([$now], $notifiedCodes));
    } catch (\Throwable $e) {
        // last_change_at is al vastgelegd; notified_at is een bonus.
    }
}

$allOk = !in_array(false, array_values($results), true);
exit($allOk ? 0 : 1);
