<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'httponly' => true,
        'samesite' => 'Strict',
        'secure' => isset($_SERVER['HTTPS']),
    ]);
    session_start();
}

define('SESSION_LIFETIME', 28800); // 8 uur in seconden
define('CLEANUP_RETENTION', 90); // dagen voor opschoning login_attempts en audit_log

function getSessionUser(): ?array {
    if (empty($_SESSION['user_id'])) return null;

    $lastActivity = $_SESSION['last_activity'] ?? 0;
    if (time() - $lastActivity > SESSION_LIFETIME) {
        $_SESSION = [];
        session_destroy();
        return null;
    }
    $_SESSION['last_activity'] = time();

    return [
        'id' => (int)$_SESSION['user_id'],
        'role' => $_SESSION['role'] ?? 'medewerker',
        'name' => $_SESSION['user_name'] ?? '',
    ];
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

// Rate limiting: max 5 pogingen per IP per 15 minuten
define('RATE_LIMIT_MAX', 5);
define('RATE_LIMIT_WINDOW', 900); // 15 minuten in seconden

function checkRateLimit(string $ip): ?string {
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
    $cutoff = date('Y-m-d H:i:s', time() - 1800); // 30 minuten
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE user_id = ? AND attempted_at >= ?');
    $stmt->execute([$userId, $cutoff]);
    $count = (int)$stmt->fetchColumn();
    if ($count >= 10) {
        logAudit($pdo, 'account_lockout', 'user', $userId, "Account #$userId geblokkeerd na $count mislukte pogingen");
        return 'Dit account is tijdelijk geblokkeerd na te veel mislukte pogingen. Probeer het over 30 minuten opnieuw.';
    }
    return null;
}

function cleanupOldRecords(PDO $pdo, string $table): void {
    $allowed = ['login_attempts', 'audit_log', 'api_requests'];
    if (!in_array($table, $allowed, true)) return;
    $cutoff = date('Y-m-d H:i:s', strtotime('-'.CLEANUP_RETENTION.' days'));
    $col = $table === 'login_attempts' ? 'attempted_at' : ($table === 'api_requests' ? 'requested_at' : 'created_at');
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
    $pdo = db();
    cleanupOldRecords($pdo, 'api_requests');
    $cutoff = date('Y-m-d H:i:s', time() - API_RATE_LIMIT_WINDOW);
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM api_requests WHERE user_id = ? AND requested_at >= ?');
    $stmt->execute([$userId, $cutoff]);
    $count = (int)$stmt->fetchColumn();
    if ($count >= API_RATE_LIMIT_MAX) {
        logAudit($pdo, 'rate_limit', 'api', $userId, "Gebruiker #$userId geblokkeerd na $count API-verzoeken");
        return 'Te veel verzoeken. Probeer het over een minuut opnieuw.';
    }
    return null;
}

function recordApiRequest(int $userId): void {
    $pdo = db();
    $stmt = $pdo->prepare('INSERT INTO api_requests (user_id) VALUES (?)');
    $stmt->execute([$userId]);
    cleanupOldRecords($pdo, 'api_requests');
}
