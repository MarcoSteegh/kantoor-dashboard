<?php
declare(strict_types=1);
// api/login.php — inloggen met rate limiting (skipCsrf: token wordt hier gegenereerd)

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

handleApiRequest(function($method, $query, $body) {
    try {
        if ($method !== 'POST') return error('Methode niet toegestaan.');

        $name = trim($body['name'] ?? '');
        $password = $body['password'] ?? '';
        $ip = getClientIp();

        if (!$name || !$password) {
            return error('Naam en wachtwoord zijn verplicht.');
        }

        $rateError = checkRateLimit($ip);
        if ($rateError) return error($rateError);

        $pdo = db();
        cleanupOldRecords($pdo, 'login_attempts');
        $stmt = $pdo->prepare('SELECT id, name, password_hash, role FROM users WHERE name = ?');
        $stmt->execute([$name]);
        $user = $stmt->fetch();

        if (!$user || !$user['password_hash'] || !password_verify($password, $user['password_hash'])) {
            $userId = $user ? (int)$user['id'] : null;

            recordLoginAttempt($ip, $name, $userId);

            // Account lockout check (10 mislukte pogingen in 30 min)
            if ($userId !== null) {
                $lockErr = checkAccountLockout($userId);
                if ($lockErr) return error($lockErr);
            }

            $max = RATE_LIMIT_MAX;
            $window = RATE_LIMIT_WINDOW;
            $stmt = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip_address = ? AND attempted_at >= ?');
            $stmt->execute([$ip, date('Y-m-d H:i:s', time() - $window)]);
            $attempts = (int)$stmt->fetchColumn();
            $remaining = max(0, $max - $attempts);

            $errorMsg = 'Ongeldige combinatie van naam en wachtwoord.';
            if ($remaining > 0) {
                $errorMsg .= " Nog $remaining poging" . ($remaining === 1 ? '' : 'en') . ".";
            }
            return error($errorMsg);
        }

        clearLoginAttempts($ip);
        clearLoginAttemptsForUser((int)$user['id']);

        // Verwijder oude sessies (force-logout bij nieuw login), behalve op localhost voor lokale dev/e2e.
        if (!isLoopbackIp($ip)) {
            removeAllUserSessions((int)$user['id']);
        }
        // Ruim ook op localhost verlopen sessies op, zodat de actieve-sessies-teller
        // niet blijft groeien met oude inlogmomenten.
        pruneStaleUserSessions((int)$user['id']);

        session_regenerate_id(true);
        $_SESSION['user_id'] = (int)$user['id'];
        $_SESSION['user_name'] = $user['name'];
        $_SESSION['role'] = $user['role'];
        $_SESSION['last_activity'] = time();
        ensureCsrfToken();

        // Registreer nieuwe sessie
        registerSession((int)$user['id']);

        return [
            'ok' => true,
            'user' => [
                'id' => (int)$user['id'],
                'name' => $user['name'],
                'role' => $user['role'],
                'csrf_token' => $_SESSION['csrf_token']
            ]
        ];
    } catch (PDOException $e) {
        error_log('login.php DB-fout: ' . $e->getMessage());
        logAppError('login.php DB-fout: ' . $e->getMessage(), 'login');
        return error('Databasefout.');
    }
}, true);
