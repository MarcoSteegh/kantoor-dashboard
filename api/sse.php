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

// Haal laatste known timestamps op
$lastTaskUpdate = getLastUpdate($pdo, 'tasks');
$lastPlanningUpdate = getLastUpdate($pdo, 'planning_items');

sendEvent('connected', ['message' => 'SSE verbinding gestaakt', 'userId' => $user['id']]);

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
    $stmt = $pdo->query("SELECT updated_by FROM $table WHERE updated_at = (SELECT MAX(updated_at) FROM $table)");
    $userId = $stmt->fetchColumn();
    if ($userId === false || $userId === null) return null;
    $userStmt = $pdo->prepare('SELECT name FROM users WHERE id = ?');
    $userStmt->execute([(int)$userId]);
    return $userStmt->fetchColumn() ?: null;
}
