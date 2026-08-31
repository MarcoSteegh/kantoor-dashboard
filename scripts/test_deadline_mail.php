<?php
declare(strict_types=1);

/**
 * scripts/test_deadline_mail.php — unit-test voor api/deadline-mail.php
 * (dagelijkse deadline-overzichten per medewerker: categorisatie, onderwerp,
 * berichtopbouw, daglimiet en run-samenvatting).
 *
 * Gebruik: php scripts/test_deadline_mail.php
 * Exit-code 0 = geslaagd, 1 = minimaal één test gefaald.
 */

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/deadline-mail.php';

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

$today = '2026-08-30';

$items = [
    ['kind' => 'task', 'label' => 'Taak', 'title' => 'IB-aangifte invoeren', 'client' => 'Bakker & Zn', 'deadline' => '2026-08-29'],
    ['kind' => 'planning', 'label' => 'BTW Q3', 'title' => '', 'client' => 'Jansen', 'deadline' => '2026-08-30'],
    ['kind' => 'task', 'label' => 'Taak', 'title' => 'Offerte sturen', 'client' => '', 'deadline' => '2026-08-31'],
    ['kind' => 'planning', 'label' => 'Jaarrekening', 'title' => '', 'client' => 'De Vries', 'deadline' => '2026-09-02'],
    ['kind' => 'planning', 'label' => 'Deponering', 'title' => '', 'client' => 'Smith', 'deadline' => '2026-09-10'],
    ['kind' => 'task', 'label' => 'Taak', 'title' => 'Zonder datum', 'client' => 'X', 'deadline' => ''],
];

echo "== categorizeDeadlineItems ==\n";
$bs = categorizeDeadlineItems($items, $today);
check('verlopen deadline in bucket overdue',
    count($bs['overdue']) === 1 && $bs['overdue'][0]['deadline'] === '2026-08-29');
check('vandaag in bucket today', count($bs['today']) === 1 && $bs['today'][0]['label'] === 'BTW Q3');
check('morgen in bucket tomorrow', count($bs['tomorrow']) === 1 && $bs['tomorrow'][0]['title'] === 'Offerte sturen');
check('binnen 7 dagen in bucket week', count($bs['week']) === 1 && $bs['week'][0]['label'] === 'Jaarrekening');
check('na 7 dagen wordt genegeerd', !in_array('2026-09-10', array_column(array_merge($bs['overdue'], $bs['today'], $bs['tomorrow'], $bs['week']), 'deadline'), true));
check('item zonder datum wordt overgeslagen',
    count($bs['overdue']) + count($bs['today']) + count($bs['tomorrow']) + count($bs['week']) === 4);
check('lege invoer geeft lege buckets', categorizeDeadlineItems([], $today) === ['overdue' => [], 'today' => [], 'tomorrow' => [], 'week' => []]);

echo "== buildDeadlineMailSubject ==\n";
check('onderwerp met verlopen deadlines',
    buildDeadlineMailSubject(['overdue' => [1, 2], 'today' => [], 'tomorrow' => [], 'week' => []])
        === 'Kantoor-Dashboard: 2 deadline(s) verlopen, 2 openstaand');
check('onderwerp zonder verlopen deadlines',
    buildDeadlineMailSubject(['overdue' => [], 'today' => [1], 'tomorrow' => [], 'week' => [2, 3]])
        === 'Kantoor-Dashboard: deadline-overzicht (3 item(s) open)');

echo "== buildDeadlineMailBody ==\n";
$body = buildDeadlineMailBody($bs, 'Bram');
check('body begint met aanhef', str_starts_with($body, "Hallo Bram,"));
check('body toont sectie Verlopen', str_contains($body, 'Verlopen:') && str_contains($body, 'IB-aangifte invoeren'));
check('body toont planninglabel met klant', str_contains($body, 'BTW Q3 — Jansen'));
check('body toont taak met klant', str_contains($body, 'Taak: IB-aangifte invoeren — Bakker & Zn'));
check('body toont taak zonder klant', str_contains($body, 'Offerte sturen') && !str_contains($body, '— 2026-08-31) Taak: Offerte sturen — '));
check('body toont deadline-datum', str_contains($body, '(2026-08-30)'));
check('body sluit af', str_contains($body, 'Met vriendelijke groet,') && str_contains($body, 'Kantoor-Dashboard'));

echo "== shouldSendDeadlineMail (daglimiet) ==\n";
check('nooit verstuurd = mag versturen', shouldSendDeadlineMail(null, $today) === true);
check('gisteren verstuurd = mag opnieuw', shouldSendDeadlineMail('2026-08-29', $today) === true);
check('vandaag verstuurd = overgeslagen', shouldSendDeadlineMail($today, $today) === false);

echo "== describeDeadlineMailResult ==\n";
$off = ['enabled' => false, 'dry_run' => false];
check('uit-stand wordt vermeld', describeDeadlineMailResult($off) === 'Deadline-mail: uit (DEADLINE_EMAIL_ENABLED staat niet aan).');
$run = [
    'enabled' => true, 'dry_run' => true, 'candidates' => 2, 'sent' => 0, 'failed' => 0,
    'skipped_no_items' => 1, 'skipped_already' => 3, 'users' => [
        ['name' => 'Bram', 'email' => 'bram@vb.nl', 'items' => 4, 'status' => 'zou_versturen'],
        ['name' => 'Anna', 'email' => 'anna@vb.nl', 'items' => 0, 'status' => 'geen_items'],
    ],
];
$desc = describeDeadlineMailResult($run);
check('droogloop staat vermeld', str_contains($desc, 'droogloop (niets verstuurd)'));
check('tellingen staan vermeld',
    str_contains($desc, '2 kandidaat') && str_contains($desc, '1 zonder items') && str_contains($desc, '3 al vandaag verstuurd'));
check('kandidaten zijn opgesomd', str_contains($desc, 'zou_versturen: Bram (b***@vb.nl, 4 item(s))'));
check('overgeslagen gebruikers niet opgesomd', !str_contains($desc, 'geen_items'));

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);