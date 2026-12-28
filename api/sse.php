<?php
declare(strict_types=1);
// api/sse.php — Server-Sent Events voor realtime updates
// Houdt database-wijzigingen bij en stuurt events naar clients

require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/db.php';

// Check auth handmatig — niet via requireAuth() want die stuurt JSON i.p.v. SSE
$user = getSessionUser();
if ($user === null) {
    http_response_code(401);
    header('Content-Type: text/event-stream');
    echo "event: error\ndata: {\"error\":\"Niet ingelogd\"}\n\n";
    if (ob_get_level() > 0) ob_flush();
    flush();
    exit;
}

// Geef de sessielock vrij zodat andere API-calls niet blokkeren tijdens een open SSE-stream.
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

// SSE headers
header('Content-Type: text/event-stream');
header('Cache-Control: no-cache');
header('Connection: keep-alive');
header('X-Accel-Buffering: no');
if (function_exists('apache_setenv')) {
    apache_setenv('no-gzip', '1');
}
@ini_set('zlib.output_compression', '0');

// Voorkom dat PHP het buffer leegmaakt
if (ob_get_level() > 0) ob_end_clean();

// Keepalive + poll interval (seconden)
$interval = 5;
$maxExecutionTime = 300; // 5 minuten max
$startTime = time();

$pdo = db();
$lastCheck = time();
$lastDeadlineCheck = 0;

// Haal laatste known timestamps op
$lastTaskUpdate = getLastUpdate($pdo, 'tasks');
$lastPlanningUpdate = getLastUpdate($pdo, 'planning_items');

sendEvent('connected', ['message' => 'SSE verbinding gestart', 'userId' => $user['id']]);

while (true) {
    if (connection_aborted()) break;
    if (time() - $startTime > $maxExecutionTime) {
        sendEvent('timeout', ['message' => 'Sessie verlopen, herlaad de pagina.']);
        break;
    }

    $now = time();

    // Check op nieuwe task updates
    $currentTaskUpdate = getLastUpdate($pdo, 'tasks');
    if ($currentTaskUpdate > $lastTaskUpdate) {
        sendEvent('tasks_updated', [
            'last_update' => $currentTaskUpdate,
            'triggered_by' => getLastModifier($pdo, 'tasks'),
        ]);
        $lastTaskUpdate = $currentTaskUpdate;
    }

    // Check op nieuwe planning updates
    $currentPlanningUpdate = getLastUpdate($pdo, 'planning_items');
    if ($currentPlanningUpdate > $lastPlanningUpdate) {
        sendEvent('planning_updated', [
            'last_update' => $currentPlanningUpdate,
            'triggered_by' => getLastModifier($pdo, 'planning_items'),
        ]);
        $lastPlanningUpdate = $currentPlanningUpdate;
    }

    // Deadline-notificaties: elke 60 seconden checken
    if ($now - $lastDeadlineCheck >= 60) {
        $notifications = getDeadlineNotifications($pdo, (int)$user['id']);
        if (!empty($notifications)) {
            sendEvent('notifications', ['notifications' => $notifications]);
        }
        $lastDeadlineCheck = $now;
    }

    // Stuur keepalive elke interval
    if ($now - $lastCheck >= $interval) {
        sendEvent('keepalive', ['timestamp' => $now]);
        $lastCheck = $now;
    }

    // Flush output
    if (ob_get_level() > 0) {
        ob_flush();
    }
    flush();

    sleep(1);
}

function sendEvent(string $type, array $data): void {
    echo "event: $type\n";
    echo "data: " . json_encode($data, JSON_UNESCAPED_UNICODE) . "\n\n";
}

function getLastUpdate(PDO $pdo, string $table): string {
    $allowed = ['tasks', 'planning_items'];
    if (!in_array($table, $allowed, true)) return '';
    $col = $table === 'tasks' ? 'updated_at' : 'updated_at';
    $stmt = $pdo->query("SELECT MAX($col) FROM $table");
    $result = $stmt->fetchColumn();
    return $result !== false ? (string)$result : '';
}

function getLastModifier(PDO $pdo, string $table): ?string {
    $allowed = ['tasks', 'planning_items'];
    if (!in_array($table, $allowed, true)) return null;
    $col = $table === 'tasks' ? 'user_id' : 'user_id';
    // Deterministisch bij gelijke seconde-timestamps: pak de meest recente rij (hoogste id).
    $stmt = $pdo->query("SELECT $col FROM $table ORDER BY updated_at DESC, id DESC LIMIT 1");
    $userId = $stmt->fetchColumn();
    if ($userId === false || $userId === null) return null;
    $userStmt = $pdo->prepare('SELECT name FROM users WHERE id = ?');
    $userStmt->execute([(int)$userId]);
    return $userStmt->fetchColumn() ?: null;
}

function getDeadlineNotifications(PDO $pdo, int $userId): array {
    $notifications = [];
    $today = date('Y-m-d');

    // Verlopen deadlines (eigen taken, niet afgerond)
    $stmt = $pdo->prepare('SELECT id, title, deadline FROM tasks WHERE user_id = ? AND status != ? AND deadline < ? ORDER BY deadline ASC LIMIT 5');
    $stmt->execute([$userId, 'Afgerond', $today]);
    $overdue = $stmt->fetchAll();
    if (!empty($overdue)) {
        $notifications[] = [
            'type' => 'overdue',
            'message' => count($overdue) . ' taak' . (count($overdue) === 1 ? '' : 'en') . ' verlopen!',
            'count' => count($overdue),
            'tasks' => array_map(fn($t) => ['id' => (int)$t['id'], 'title' => $t['title'], 'deadline' => $t['deadline']], $overdue),
        ];
    }

    // Deadlines vandaag
    $stmt = $pdo->prepare('SELECT id, title, deadline FROM tasks WHERE user_id = ? AND status != ? AND deadline = ? LIMIT 5');
    $stmt->execute([$userId, 'Afgerond', $today]);
    $todayTasks = $stmt->fetchAll();
    if (!empty($todayTasks)) {
        $notifications[] = [
            'type' => 'today',
            'message' => count($todayTasks) . ' taak' . (count($todayTasks) === 1 ? '' : 'en') . ' deadline vandaag.',
            'count' => count($todayTasks),
            'tasks' => array_map(fn($t) => ['id' => (int)$t['id'], 'title' => $t['title']], $todayTasks),
        ];
    }

    // Deadlines morgen
    $tomorrow = date('Y-m-d', strtotime('+1 day'));
    $stmt = $pdo->prepare('SELECT id, title, deadline FROM tasks WHERE user_id = ? AND status != ? AND deadline = ? LIMIT 5');
    $stmt->execute([$userId, 'Afgerond', $tomorrow]);
    $tomorrowTasks = $stmt->fetchAll();
    if (!empty($tomorrowTasks)) {
        $notifications[] = [
            'type' => 'tomorrow',
            'message' => count($tomorrowTasks) . ' taak' . (count($tomorrowTasks) === 1 ? '' : 'en') . ' deadline morgen.',
            'count' => count($tomorrowTasks),
            'tasks' => array_map(fn($t) => ['id' => (int)$t['id'], 'title' => $t['title']], $tomorrowTasks),
        ];
    }

    // Deadlines deze week
    $nextWeek = date('Y-m-d', strtotime('+7 days'));
    $stmt = $pdo->prepare('SELECT id, title, deadline FROM tasks WHERE user_id = ? AND status != ? AND deadline > ? AND deadline <= ? ORDER BY deadline ASC LIMIT 10');
    $stmt->execute([$userId, 'Afgerond', $tomorrow, $nextWeek]);
    $weekTasks = $stmt->fetchAll();
    if (!empty($weekTasks)) {
        $notifications[] = [
            'type' => 'this_week',
            'message' => count($weekTasks) . ' taak' . (count($weekTasks) === 1 ? '' : 'en') . ' deze week.',
            'count' => count($weekTasks),
            'tasks' => array_map(fn($t) => ['id' => (int)$t['id'], 'title' => $t['title'], 'deadline' => $t['deadline']], $weekTasks),
        ];
    }

    return $notifications;
}
