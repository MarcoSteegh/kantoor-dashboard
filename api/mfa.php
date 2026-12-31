<?php
declare(strict_types=1);
// api/mfa.php — self-service MFA (2FA/TOTP) voor alle rollen + beheerder-reset.
//   GET             -> { enabled }  (is 2FA ingeschakeld)
//   POST {action:generate} -> nieuw geheim (pending; activeer daarna met 'enable')
//   POST {action:enable, code} -> schakel 2FA in met de opgegeven code
//   POST {action:disable, code} -> schakel 2FA uit (vereist een geldige code)
//   POST {action:reset, user_id} -> beheerder: 2FA intrekken (nieuwe telefoon)

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/totp.php';
require_once __DIR__ . '/mfa-reset-lib.php';

handleApiRequest(function($method, $query, $body) {
    try {
        $admin = requireAuth();
        if (!in_array($admin['role'], ['beheerder', 'senior_goedkeurder', 'medewerker'], true)) {
            http_response_code(403);
            return error('Geen MFA-instellingen beschikbaar voor deze rol.', 403);
        }
        $pdo = db();
        $userId = (int)$admin['id'];

        $stmt = $pdo->prepare('SELECT totp_secret, totp_enabled FROM users WHERE id = ?');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        $current = $row && is_string($row['totp_secret']) ? $row['totp_secret'] : '';
        $enabled = (int)($row['totp_enabled'] ?? 0) === 1;

        if ($method === 'GET') {
            return ok(['enabled' => $enabled]);
        }

        if ($method !== 'POST') return error('Methode niet toegestaan.');

        $action = (string)($body['action'] ?? '');

        if ($action === 'reset') {
            $resetAdmin = requireAdmin();
            $targetId = (int)($body['user_id'] ?? 0);
            if ($targetId <= 0) return error('Ongeldig gebruikers-ID.');
            try {
                return ok(resetUserMfa($pdo, $targetId, (int)$resetAdmin['id']));
            } catch (InvalidArgumentException $e) {
                return error($e->getMessage(), 404);
            }
        }

        if ($action === 'generate') {
            if ($enabled) {
                $code = (string)($body['code'] ?? '');
                if ($code === '') return error('De 6-cijferige code ontbreekt.');
                if (!totpVerify((string)$current, $code)) return error('De opgegeven code is onjuist of verlopen.');
            }
            $secret = totpGenerateSecret();
            $upd = $pdo->prepare('UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?');
            $upd->execute([$secret, $userId]);
            logAudit($pdo, 'mfa_generate', 'user', $userId, 'Nieuwe 2FA-sleutel gegenereerd (nog niet geactiveerd)', $userId);
            return ok([
                'secret' => $secret,
                'otpauthUri' => totpUri($secret, MFA_ISSUER, (string)$admin['name']),
                'account' => (string)$admin['name'],
            ]);
        }

        if ($action === 'enable') {
            $code = (string)($body['code'] ?? '');
            if ($code === '') return error('De 6-cijferige code ontbreekt.');
            if ($current === '') return error('Eerst een 2FA-sleutel genereren.');
            if (!totpVerify($current, $code)) return error('De opgegeven code is onjuist of verlopen.');
            $upd = $pdo->prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?');
            $upd->execute([$userId]);
            logAudit($pdo, 'mfa_enable', 'user', $userId, 'Twee-factor-authenticatie ingeschakeld', $userId);
            return ok(['enabled' => true]);
        }

        if ($action === 'disable') {
            $code = (string)($body['code'] ?? '');
            if ($code === '') return error('De 6-cijferige code ontbreekt.');
            if ($current === '' || !$enabled) return error('Twee-factor-authenticatie is niet ingeschakeld.');
            if (!totpVerify($current, $code)) return error('De opgegeven code is onjuist of verlopen.');
            $upd = $pdo->prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?');
            $upd->execute([$userId]);
            logAudit($pdo, 'mfa_disable', 'user', $userId, 'Twee-factor-authenticatie uitgeschakeld', $userId);
            return ok(['enabled' => false]);
        }

        return error('Onbekende actie.');
    } catch (PDOException $e) {
        error_log('mfa.php DB-fout: ' . $e->getMessage());
        logAppError('mfa.php DB-fout: ' . $e->getMessage(), 'mfa');
        return error('Databasefout.');
    }
});
