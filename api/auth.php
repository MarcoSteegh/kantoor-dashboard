<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';

// Session GC config
ini_set('session.gc_maxlifetime', (string) 28800);
ini_set('session.gc_probability', '1');
ini_set('session.gc_divisor', '100');

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'httponly' => true,
        'samesite' => 'Strict',
        'secure' => isSecureRequest(),
        'lifetime' => 0,
    ]);
    session_start();
}

define('SESSION_LIFETIME', 28800); // 8 uur in seconden
define('CLEANUP_RETENTION', 90); // dagen voor opschoning login_attempts en audit_log

function getSessionUser(): ?array {
    if (empty($_SESSION['user_id'])) return null;

    $lastActivity = $_SESSION['last_activity'] ?? 0;
    if (time() - $lastActivity > SESSION_LIFETIME) {
        destroyCurrentSession();
        return null;
    }
    $_SESSION['last_activity'] = time();

    // Controleer of sessie nog geldig is in active_sessions en registreer
    // tegelijk een 'laatst gezien'-hartslag voor de actieve-sessies-teller.
    $sessionId = session_id();
    $pdo = db();
    $stmt = $pdo->prepare('SELECT id FROM active_sessions WHERE session_id = ? AND user_id = ?');
    $stmt->execute([$sessionId, (int)$_SESSION['user_id']]);
    if (!$stmt->fetch()) {
        destroyCurrentSession();
        return null;
    }
    $upd = $pdo->prepare('UPDATE active_sessions SET last_activity = ? WHERE session_id = ? AND user_id = ?');
    $upd->execute([date('Y-m-d H:i:s'), $sessionId, (int)$_SESSION['user_id']]);

    return [
        'id' => (int)$_SESSION['user_id'],
        'role' => $_SESSION['role'] ?? 'medewerker',
        'name' => $_SESSION['user_name'] ?? '',
    ];
}

function destroyCurrentSession(): void {
    $sessionId = session_id();
    if ($sessionId && !empty($_SESSION['user_id'])) {
        try {
            $pdo = db();
            $stmt = $pdo->prepare('DELETE FROM active_sessions WHERE session_id = ?');
            $stmt->execute([$sessionId]);
        } catch (\Throwable $e) {
            error_log('Failed to remove session: ' . $e->getMessage());
            logAppError('Failed to remove session: ' . $e->getMessage(), 'auth');
        }
    }
    $_SESSION = [];
    session_destroy();
}

function registerSession(int $userId): void {
    $pdo = db();
    $sessionId = session_id();
    $ip = getClientIp();
    $stmt = $pdo->prepare('INSERT INTO active_sessions (user_id, session_id, ip_address, last_activity) VALUES (?, ?, ?, ?)');
    $stmt->execute([$userId, $sessionId, $ip, date('Y-m-d H:i:s')]);
}

function removeAllUserSessions(int $userId): void {
    $pdo = db();
    $stmt = $pdo->prepare('DELETE FROM active_sessions WHERE user_id = ?');
    $stmt->execute([$userId]);
}

/** Verwijder sessies van een gebruiker die langer dan SESSION_LIFETIME niet actief zijn geweest. */
function pruneStaleUserSessions(int $userId): void {
    $pdo = db();
    $cutoff = date('Y-m-d H:i:s', time() - SESSION_LIFETIME);
    $stmt = $pdo->prepare('DELETE FROM active_sessions WHERE user_id = ? AND last_activity < ?');
    $stmt->execute([$userId, $cutoff]);
}

function requireAuth(): array {
    $user = getSessionUser();
    if ($user === null) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'error' => 'Niet ingelogd.']);
        exit;
    }
    return $user;
}

function requireAdmin(): array {
    $user = requireAuth();
    if ($user['role'] !== 'beheerder') {
        http_response_code(403);
        echo json_encode(['ok' => false, 'error' => 'Geen beheerdersrechten.']);
        exit;
    }
    return $user;
}

function requireSeniorApprover(): array {
    $user = requireAuth();
    if ($user['role'] !== 'senior_goedkeurder') {
        http_response_code(403);
        echo json_encode(['ok' => false, 'error' => 'Geen senior-goedkeurdersrechten.']);
        exit;
    }
    return $user;
}

// Login rate limiting: max 5 pogingen per IP per 15 minuten
define('RATE_LIMIT_MAX', 5);
define('RATE_LIMIT_WINDOW', 900);

function checkRateLimit(string $ip): ?string {
    if (isLoopbackIp($ip)) {
        return null;
    }

    $pdo = db();
    $cutoff = date('Y-m-d H:i:s', time() - RATE_LIMIT_WINDOW);
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip_address = ? AND attempted_at >= ?');
    $stmt->execute([$ip, $cutoff]);
    $count = (int)$stmt->fetchColumn();

    if ($count >= RATE_LIMIT_MAX) {
        logAudit($pdo, 'rate_limit', 'login', null, "IP $ip geblokkeerd na $count inlogpogingen");
        $retryAfter = RATE_LIMIT_WINDOW;
        return "Te veel inlogpogingen. Probeer het over " . ceil($retryAfter / 60) . " minuten opnieuw.";
    }
    return null;
}

function recordLoginAttempt(string $ip, string $username, ?int $userId = null): void {
    if (isLoopbackIp($ip)) {
        return;
    }

    $pdo = db();
    $stmt = $pdo->prepare('INSERT INTO login_attempts (ip_address, username, user_id) VALUES (?, ?, ?)');
    $stmt->execute([$ip, $username, $userId]);
}

function clearLoginAttempts(string $ip): void {
    $pdo = db();
    $stmt = $pdo->prepare('DELETE FROM login_attempts WHERE ip_address = ?');
    $stmt->execute([$ip]);
    cleanupOldRecords($pdo, 'login_attempts');
}

function clearLoginAttemptsForUser(int $userId): void {
    $pdo = db();
    $stmt = $pdo->prepare('DELETE FROM login_attempts WHERE user_id = ?');
    $stmt->execute([$userId]);
}

function checkAccountLockout(int $userId): ?string {
    $pdo = db();
    $cutoff = date('Y-m-d H:i:s', time() - 1800);
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE user_id = ? AND attempted_at >= ?');
    $stmt->execute([$userId, $cutoff]);
    $count = (int)$stmt->fetchColumn();
    if ($count >= 10) {
        logAudit($pdo, 'account_lockout', 'user', $userId, "Account #$userId geblokkeerd na $count mislukte pogingen", $userId);
        return 'Dit account is tijdelijk geblokkeerd na te veel mislukte pogingen. Probeer het over 30 minuten opnieuw.';
    }
    return null;
}

function cleanupOldRecords(PDO $pdo, string $table): void {
    $allowed = ['login_attempts', 'audit_log', 'api_requests', 'ip_requests', 'active_sessions', 'usage_log', 'app_log', 'request_log'];
    if (!in_array($table, $allowed, true)) return;
    $cutoff = date('Y-m-d H:i:s', strtotime('-'.CLEANUP_RETENTION.' days'));
    $col = match($table) {
        'login_attempts' => 'attempted_at',
        'api_requests', 'ip_requests' => 'requested_at',
        'active_sessions' => 'created_at',
        default => 'created_at',
    };
    $stmt = $pdo->prepare("DELETE FROM $table WHERE $col < ?");
    $stmt->execute([$cutoff]);
}

// CSRF-bescherming
function ensureCsrfToken(): void {
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function requireCsrfToken(): void {
    $header = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['_csrf_token'] ?? ($_GET['_csrf_token'] ?? ''));
    if ($header === '' || $header !== ($_SESSION['csrf_token'] ?? '')) {
        http_response_code(403);
        echo json_encode(['ok' => false, 'error' => 'Ongeldig CSRF-token.']);
        exit;
    }
}

// API rate limiting: max 30 muterende requests per gebruiker per minuut
define('API_RATE_LIMIT_MAX', 30);
define('API_RATE_LIMIT_WINDOW', 60);

function checkApiRateLimit(int $userId): ?string {
    if (isLoopbackIp(getClientIp())) {
        return null;
    }

    $pdo = db();
    cleanupOldRecords($pdo, 'api_requests');
    $cutoff = date('Y-m-d H:i:s', time() - API_RATE_LIMIT_WINDOW);
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM api_requests WHERE user_id = ? AND requested_at >= ?');
    $stmt->execute([$userId, $cutoff]);
    $count = (int)$stmt->fetchColumn();
    if ($count >= API_RATE_LIMIT_MAX) {
        logAudit($pdo, 'rate_limit', 'api', $userId, "Gebruiker #$userId geblokkeerd na $count API-verzoeken", $userId);
        return 'Te veel verzoeken. Probeer het over een minuut opnieuw.';
    }
    return null;
}

function recordApiRequest(int $userId): void {
    if (isLoopbackIp(getClientIp())) {
        return;
    }

    $pdo = db();
    $stmt = $pdo->prepare('INSERT INTO api_requests (user_id) VALUES (?)');
    $stmt->execute([$userId]);
    cleanupOldRecords($pdo, 'api_requests');
}

// Globale IP rate limiting: max 100 requests per IP per minuut (ongeacht authenticatie)
define('IP_RATE_LIMIT_MAX', 100);
define('IP_RATE_LIMIT_WINDOW', 60);

function isLoopbackIp(string $ip): bool {
    return $ip === '127.0.0.1'
        || $ip === '::1'
        || str_starts_with($ip, '::ffff:127.0.0.1');
}

function checkIpRateLimit(string $ip): ?string {
    if (isLoopbackIp($ip)) {
        return null;
    }

    $pdo = db();
    cleanupOldRecords($pdo, 'ip_requests');
    $cutoff = date('Y-m-d H:i:s', time() - IP_RATE_LIMIT_WINDOW);
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM ip_requests WHERE ip_address = ? AND requested_at >= ?');
    $stmt->execute([$ip, $cutoff]);
    $count = (int)$stmt->fetchColumn();
    if ($count >= IP_RATE_LIMIT_MAX) {
        logAudit($pdo, 'rate_limit', 'ip', null, "IP $ip geblokkeerd na $count verzoeken");
        return 'Te veel verzoeken vanaf dit IP-adres. Probeer het over een minuut opnieuw.';
    }
    return null;
}

function recordIpRequest(string $ip): void {
    if (isLoopbackIp($ip)) {
        return;
    }

    $pdo = db();
    $stmt = $pdo->prepare('INSERT INTO ip_requests (ip_address) VALUES (?)');
    $stmt->execute([$ip]);
}

// Upload rate limiting: max 5 uploads per gebruiker per 5 minuten
define('UPLOAD_RATE_LIMIT_MAX', 5);
define('UPLOAD_RATE_LIMIT_WINDOW', 300);

function checkUploadRateLimit(int $userId): ?string {
    if (isLoopbackIp(getClientIp())) {
        return null;
    }

    $pdo = db();
    $cutoff = date('Y-m-d H:i:s', time() - UPLOAD_RATE_LIMIT_WINDOW);
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM api_requests WHERE user_id = ? AND requested_at >= ? AND action LIKE "upload:%"');
    $stmt->execute([$userId, $cutoff]);
    $count = (int)$stmt->fetchColumn();
    if ($count >= UPLOAD_RATE_LIMIT_MAX) {
        return 'Te veel uploads. Probeer het over ' . ceil(UPLOAD_RATE_LIMIT_WINDOW / 60) . ' minuten opnieuw.';
    }
    return null;
}

function recordUploadRequest(int $userId, string $type): void {
    if (isLoopbackIp(getClientIp())) {
        return;
    }

    $pdo = db();
    $stmt = $pdo->prepare('INSERT INTO api_requests (user_id, action) VALUES (?, ?)');
    $stmt->execute([$userId, "upload:$type"]);
    cleanupOldRecords($pdo, 'api_requests');
}
