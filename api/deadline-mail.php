<?php
declare(strict_types=1);
// api/deadline-mail.php — dagelijkse deadline-overzichten per medewerker.
// Verzamelt per gebruiker openstaande taken en planning-items met een deadline,
// bouwt daar een tekstoverzicht van en stuurt dat (maximaal 1x per dag per
// gebruiker, bijgehouden in deadline_email_state) via sendEmailNotification().
// De pure functies zijn unit-testbaar; de DB-delen draaien gepland in de
// alert-controle (alert-cron.php).

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/alert-notify.php';

const DEADLINE_MAIL_TASK_DONE = 'Afgerond';
const DEADLINE_MAIL_PLANNING_DONE = 'gereed';
const DEADLINE_MAIL_LOOKAHEAD_DAYS = 7;

/**
 * Verdeel deadline-items over categorieën op basis van vandaag.
 *
 * @param array $items  Items als ['kind'=>..,'label'=>..,'title'=>..,'client'=>..,'deadline'=>'Y-m-d']
 * @param string $today  Vandaag (Y-m-d), voor tests injecteerbaar
 * @return array{overdue:array, today:array, tomorrow:array, week:array}
 */
function categorizeDeadlineItems(array $items, string $today): array {
    $tomorrow = date('Y-m-d', strtotime($today . ' +1 day'));
    $weekEnd = date('Y-m-d', strtotime($today . ' +' . DEADLINE_MAIL_LOOKAHEAD_DAYS . ' days'));
    $buckets = ['overdue' => [], 'today' => [], 'tomorrow' => [], 'week' => []];
    foreach ($items as $item) {
        $deadline = (string)($item['deadline'] ?? '');
        if ($deadline === '') continue;
        if ($deadline < $today) {
            $buckets['overdue'][] = $item;
        } elseif ($deadline === $today) {
            $buckets['today'][] = $item;
        } elseif ($deadline === $tomorrow) {
            $buckets['tomorrow'][] = $item;
        } elseif ($deadline > $tomorrow && $deadline <= $weekEnd) {
            $buckets['week'][] = $item;
        }
    }
    return $buckets;
}

/**
 * Klantnaam van een taak: bij voorkeur uit de dossier-meta in notes
 * ([[DOSSIER_META]]{json}), anders via het dossiernummer (clients.client_number).
 */
function deadlineMailTaskClient(string $notes, ?string $joinedClient): string {
    if (str_starts_with($notes, '[[DOSSIER_META]]')) {
        $payload = substr($notes, strlen('[[DOSSIER_META]]'));
        $line = strtok($payload, "\n");
        $meta = json_decode($line === false ? '' : $line, true);
        if (is_array($meta)) {
            $client = trim((string)($meta['client'] ?? ''));
            if ($client !== '') return $client;
        }
    }
    return $joinedClient !== null ? (string)$joinedClient : '';
}

/** Haal taken + planning-items van een gebruiker op en sorteer op deadline. */
function fetchUserDeadlineRows(PDO $pdo, int $userId): array {
    $items = [];
    $stmt = $pdo->prepare('SELECT t.title, t.deadline, t.notes, c.name AS client
        FROM tasks t
        LEFT JOIN clients c ON c.client_number = t.dossier_id
        WHERE t.user_id = ? AND t.status != ? AND t.deadline IS NOT NULL');
    $stmt->execute([$userId, DEADLINE_MAIL_TASK_DONE]);
    foreach ($stmt->fetchAll() as $row) {
        $items[] = [
            'kind' => 'task',
            'label' => 'Taak',
            'title' => (string)$row['title'],
            'client' => deadlineMailTaskClient((string)($row['notes'] ?? ''), $row['client'] ?? null),
            'deadline' => (string)$row['deadline'],
        ];
    }
    $stmt = $pdo->prepare('SELECT pi.type, pi.deadline, c.name AS client
        FROM planning_items pi
        LEFT JOIN clients c ON c.id = pi.client_id
        WHERE pi.user_id = ? AND pi.status != ? AND pi.deadline IS NOT NULL');
    $stmt->execute([$userId, DEADLINE_MAIL_PLANNING_DONE]);
    foreach ($stmt->fetchAll() as $row) {
        $type = (string)$row['type'];
        $items[] = [
            'kind' => 'planning',
            'label' => PLANNING_TYPE_LABELS[$type]['label'] ?? $type,
            'title' => '',
            'client' => $row['client'] !== null ? (string)$row['client'] : '',
            'deadline' => (string)$row['deadline'],
        ];
    }
    usort($items, static fn(array $a, array $b): int => strcmp($a['deadline'], $b['deadline']));
    return $items;
}

/** Onderwerp van de deadline-mail. */
function buildDeadlineMailSubject(array $summary): string {
    $overdue = count($summary['overdue']);
    $total = $overdue
        + count($summary['today'])
        + count($summary['tomorrow'])
        + count($summary['week']);
    if ($overdue > 0) {
        return "Kantoor-Dashboard: $overdue deadline(s) verlopen, $total openstaand";
    }
    return "Kantoor-Dashboard: deadline-overzicht ($total item(s) open)";
}

/** Tekst van de deadline-mail (platte tekst, UTF-8). */
function buildDeadlineMailBody(array $summary, string $userName): string {
    $lines = [];
    $lines[] = 'Hallo ' . $userName . ',';
    $lines[] = '';
    $lines[] = 'Hieronder je openstaande deadlines voor vandaag en deze week:';
    $lines[] = '';
    $sections = [
        'overdue' => 'Verlopen',
        'today' => 'Vandaag',
        'tomorrow' => 'Morgen',
        'week' => 'Deze week',
    ];
    foreach ($sections as $key => $heading) {
        $rows = $summary[$key] ?? [];
        if ($rows === []) continue;
        $lines[] = $heading . ':';
        foreach ($rows as $item) {
            $client = $item['client'] !== '' ? ' — ' . $item['client'] : '';
            $title = $item['title'] !== '' ? ': ' . $item['title'] : '';
            $lines[] = '  - (' . $item['deadline'] . ') ' . $item['label'] . $title . $client;
        }
        $lines[] = '';
    }
    $lines[] = 'Na inloggen in het Kantoor-Dashboard kun je alles afhandelen.';
    $lines[] = '';
    $lines[] = 'Met vriendelijke groet,';
    $lines[] = 'Kantoor-Dashboard';
    return implode("\n", $lines);
}

/** Mag er vandaag opnieuw een deadline-mail worden gestuurd? */
function shouldSendDeadlineMail(?string $lastSent, string $today): bool {
    return $lastSent === null || $lastSent !== $today;
}

/** Samenvatting van een deadline-mail-run (afgerond overzicht per gebruiker). */
function describeDeadlineMailResult(array $r): string {
    if (empty($r['enabled'])) {
        return 'Deadline-mail: uit (DEADLINE_EMAIL_ENABLED staat niet aan).';
    }
    $mode = !empty($r['dry_run']) ? 'droogloop (niets verstuurd)' : 'klaar';
    $lines = [
        'Deadline-mail (' . $mode . '): ' . $r['candidates'] . ' kandidaat, '
            . $r['sent'] . ' verstuurd, ' . $r['failed'] . ' mislukt, '
            . $r['skipped_no_items'] . ' zonder items, ' . $r['skipped_already'] . ' al vandaag verstuurd.',
    ];
    foreach ($r['users'] as $u) {
        if (in_array($u['status'], ['zou_versturen', 'verstuurd', 'mislukt'], true)) {
            $lines[] = '  - ' . $u['status'] . ': ' . $u['name'] . ' (' . maskEmail($u['email']) . ', ' . $u['items'] . ' item(s))';
        }
    }
    return implode("\n", $lines);
}

/**
 * Stuur deadline-overzichten naar alle gebruikers met een e-mailadres.
 *
 * Regels: alleen als DEADLINE_EMAIL_ENABLED aan staat; gebruikers zonder e-mail
 * of zonder openstaande deadlines worden overgeslagen; standaard max. 1 e-mail
 * per gebruiker per dag (bijgehouden in deadline_email_state). $force negeert
 * de daglimiet (maar stuurt ook alleen als er iets openstaat); $dryRun rekent
 * alleen uit en stuurt niets (en schrijft de daglimiet ook niet weg).
 *
 * @return array{enabled:bool, dry_run:bool, candidates:int, sent:int, failed:int,
 *               skipped_no_items:int, skipped_already:int, users:array}
 */
function runDeadlineMail(PDO $pdo, bool $force = false, bool $dryRun = false): array {
    $result = [
        'enabled' => false,
        'dry_run' => $dryRun,
        'candidates' => 0,
        'sent' => 0,
        'failed' => 0,
        'skipped_no_items' => 0,
        'skipped_already' => 0,
        'users' => [],
    ];
    if (!filter_var(env('DEADLINE_EMAIL_ENABLED', 'false'), FILTER_VALIDATE_BOOLEAN)) {
        return $result;
    }
    $result['enabled'] = true;

    $users = $pdo->query("SELECT id, name, email FROM users WHERE email IS NOT NULL AND TRIM(email) <> '' ORDER BY name")
        ->fetchAll();
    $from = env('DEADLINE_EMAIL_FROM');
    if (trim($from) === '') $from = env('ALERT_EMAIL_FROM');
    if (trim($from) === '') $from = 'kantoor-dashboard@localhost';

    $today = date('Y-m-d');
    $stateOk = true;

    foreach ($users as $user) {
        $userId = (int)$user['id'];
        $name = (string)$user['name'];
        $email = (string)$user['email'];
        $entry = ['name' => $name, 'email' => $email, 'items' => 0, 'status' => ''];

        $summary = categorizeDeadlineItems(fetchUserDeadlineRows($pdo, $userId), $today);
        $entry['items'] = count($summary['overdue'])
            + count($summary['today'])
            + count($summary['tomorrow'])
            + count($summary['week']);
        if ($entry['items'] === 0) {
            $entry['status'] = 'geen_items';
            $result['skipped_no_items']++;
            $result['users'][] = $entry;
            continue;
        }

        $lastSent = null;
        if ($stateOk) {
            try {
                $stmt = $pdo->prepare('SELECT sent_on FROM deadline_email_state WHERE user_id = ?');
                $stmt->execute([$userId]);
                $val = $stmt->fetchColumn();
                $lastSent = ($val !== false && $val !== null) ? (string)$val : null;
            } catch (\Throwable $e) {
                $stateOk = false; // tabel ontbreekt nog: niet blokkeren
            }
        }

        if ($dryRun) {
            $entry['status'] = 'zou_versturen';
            $result['candidates']++;
            $result['users'][] = $entry;
            continue;
        }
        if (!$force && !shouldSendDeadlineMail($lastSent, $today)) {
            $entry['status'] = 'al_verstuurd';
            $result['skipped_already']++;
            $result['users'][] = $entry;
            continue;
        }

        $sent = sendEmailNotification(
            $email,
            $from,
            buildDeadlineMailSubject($summary),
            buildDeadlineMailBody($summary, $name)
        );
        if ($sent) {
            $entry['status'] = 'verstuurd';
            $result['sent']++;
            if ($stateOk) {
                try {
                    $stmt = $pdo->prepare(
                        'INSERT INTO deadline_email_state (user_id, sent_on) VALUES (?, ?)
                         ON DUPLICATE KEY UPDATE sent_on = VALUES(sent_on)'
                    );
                    $stmt->execute([$userId, $today]);
                } catch (\Throwable $e) {
                    $stateOk = false;
                }
            }
        } else {
            $entry['status'] = 'mislukt';
            $result['failed']++;
            logAppError('Deadline-mail versturen naar ' . $email . ' mislukt via mail().', 'deadline-mail', $userId);
        }
        $result['users'][] = $entry;
    }
    return $result;
}

/** Status voor het Status-scherm (meldingen-kaart). */
function deadlineMailStatus(PDO $pdo): array {
    $enabled = filter_var(env('DEADLINE_EMAIL_ENABLED', 'false'), FILTER_VALIDATE_BOOLEAN);
    $usersWithEmail = 0;
    $sentToday = 0;
    $lastSent = null;
    try {
        $usersWithEmail = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE email IS NOT NULL AND TRIM(email) <> ''")
            ->fetchColumn();
        $val = $pdo->query('SELECT MAX(sent_on) FROM deadline_email_state')->fetchColumn();
        $lastSent = ($val !== false && $val !== null) ? (string)$val : null;
        $sentToday = (int)$pdo->query('SELECT COUNT(*) FROM deadline_email_state WHERE sent_on = CURRENT_DATE')
            ->fetchColumn();
    } catch (\Throwable $e) {
        // deadline_email_state ontbreekt nog (vóór migratie 035)
    }
    return [
        'enabled' => $enabled,
        'users_with_email' => $usersWithEmail,
        'sent_today' => $sentToday,
        'last_sent' => $lastSent,
    ];
}