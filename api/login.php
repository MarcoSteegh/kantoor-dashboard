<?php
declare(strict_types=1);
// api/login.php — inloggen met rate limiting (skipCsrf: token wordt hier gegenereerd).
// Alle medewerkers doorlopen daarna een MFA-stap (TOTP): eerst naam+wachtwoord,
// dan de 6-cijferige code. Een gebruiker zonder ingeschakelde 2FA moet eerst enrollen.

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/totp.php';

/** Bouw de sessie op voor een geverifieerde gebruiker (gedeeld door beide stappen). */
function finalizeLogin(PDO $pdo, array $user): array {
    clearLoginAttempts(getClientIp());
    clearLoginAttemptsForUser((int)$user['id']);

    // Verwijder oude sessies (force-logout bij nieuw login), behalve op localhost voor lokale dev/e2e.
    if (!isLoopbackIp(getClientIp())) {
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
}

handleApiRequest(function($method, $query, $body) {
    try {
        if ($method !== 'POST') return error('Methode niet toegestaan.');

        $ip = getClientIp();
        $action = trim((string)($body['action'] ?? ''));

        // ── Stap 2: TOTP-code verifiëren ───────────────────────────────────
        if ($action === 'mfa') {
            $code = (string)($body['code'] ?? '');
            $mfaToken = (string)($body['mfaToken'] ?? '');
            if ($code === '' || $mfaToken === '') {
                return error('De 6-cijferige code ontbreekt.');
            }

            $key = env('CREDENTIALS_KEY');
            if ($key === '') {
                logAppError('MFA niet beschikbaar: CREDENTIALS_KEY ontbreekt in .env', 'login');
                return error('Twee-factor-authenticatie is niet beschikbaar (serverconfiguratie).');
            }

            $rateError = checkRateLimit($ip);
            if ($rateError) return error($rateError);

            $pdo = db();
            $userId = mfaPeekToken($pdo, $mfaToken, $key);
            if ($userId === null) {
                return error('De 2FA-stap is verlopen of al gebruikt. Log opnieuw in.');
            }
            $stmt = $pdo->prepare('SELECT id, name, password_hash, role, totp_secret, totp_enabled FROM users WHERE id = ?');
            $stmt->execute([$userId]);
            $user = $stmt->fetch();

            if (!$user || !in_array($user['role'], ['beheerder', 'senior_goedkeurder', 'medewerker'], true) || !$user['totp_secret']) {
                return error('Onjuiste 2FA-sessie. Log opnieuw in.');
            }

            if (!totpVerify((string)$user['totp_secret'], $code)) {
                recordLoginAttempt($ip, (string)$user['name'], $userId);
                $lockErr = checkAccountLockout($userId);
                if ($lockErr) return error($lockErr);
                return error('De opgegeven code is onjuist of verlopen. Probeer het opnieuw.');
            }

            // Token pas na succesvolle TOTP-verificatie consumeren (anti-replay).
            if (!mfaConsumeToken($pdo, $mfaToken, $key)) {
                return error('De 2FA-stap is verlopen of al gebruikt. Log opnieuw in.');
            }

            // Eerste keer inschakelen (enroll) activeren.
            if ((int)$user['totp_enabled'] !== 1) {
                $upd = $pdo->prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?');
                $upd->execute([$userId]);
                logAudit($pdo, 'mfa_enable', 'user', $userId, 'Twee-factor-authenticatie ingeschakeld', $userId);
            }

            return finalizeLogin($pdo, $user);
        }

        // ── Stap 1: naam + wachtwoord ──────────────────────────────────────
        $name = trim($body['name'] ?? '');
        $password = $body['password'] ?? '';

        if (!$name || !$password) {
            return error('Naam en wachtwoord zijn verplicht.');
        }

        $rateError = checkRateLimit($ip);
        if ($rateError) return error($rateError);

        $pdo = db();
        cleanupOldRecords($pdo, 'login_attempts');
        $stmt = $pdo->prepare('SELECT id, name, password_hash, role, totp_secret, totp_enabled FROM users WHERE name = ?');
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
            // 401: de authenticatie is mislukt. De API gaf hiervoor HTTP 200,
            // waardoor clients die op de statuscode letten een mislukte login als
            // succes zagen.
            return error($errorMsg, 401);
        }

        // Alle rollen doorlopen MFA; medewerkers moeten 2FA ook eerst enrollen.
        if (in_array($user['role'], ['beheerder', 'senior_goedkeurder', 'medewerker'], true)) {
            $key = env('CREDENTIALS_KEY');
            if ($key === '') {
                logAppError('MFA niet beschikbaar: CREDENTIALS_KEY ontbreekt in .env', 'login');
                return error('Twee-factor-authenticatie is niet beschikbaar (serverconfiguratie).');
            }

            $enrolled = (int)$user['totp_enabled'] === 1;
            $secret = is_string($user['totp_secret']) ? $user['totp_secret'] : '';

            $response = [
                'ok' => true,
                'mfaRequired' => true,
                'mfaToken' => mfaCreateToken($pdo, (int)$user['id'], $key),
                'enrollRequired' => !$enrolled,
                'account' => $user['name'],
            ];

            if (!$enrolled) {
                // Nog geen geheim: genereer en bewaar het als 'pending' tot de code klopt.
                if ($secret === '') {
                    $secret = totpGenerateSecret();
                    $upd = $pdo->prepare('UPDATE users SET totp_secret = ? WHERE id = ?');
                    $upd->execute([$secret, (int)$user['id']]);
                }
                $response['secret'] = $secret;
                $response['otpauthUri'] = totpUri($secret, MFA_ISSUER, (string)$user['name']);
            }

            return $response;
        }

        return finalizeLogin($pdo, $user);
    } catch (PDOException $e) {
        error_log('login.php DB-fout: ' . $e->getMessage());
        logAppError('login.php DB-fout: ' . $e->getMessage(), 'login');
        return error('Databasefout.');
    }
}, true);
