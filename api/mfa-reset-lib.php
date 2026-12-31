<?php
declare(strict_types=1);
// api/mfa-reset-lib.php — gedeelde 2FA-reset voor API (beheerder) en CLI.
// Verwijdert het TOTP-geheim en trekt alle lopende 2FA-inlog- en sessietokens
// van de doelgebruiker in. De gebruiker enrolt daarna zelf bij de volgende login.

require_once __DIR__ . '/log.php';

/**
 * @return array{user_id:int, name:string, enabled:false}
 * @throws InvalidArgumentException wanneer de gebruiker niet bestaat
 */
function resetUserMfa(PDO $pdo, int $targetId, ?int $actorId = null): array {
    $stmt = $pdo->prepare('SELECT id, name FROM users WHERE id = ?');
    $stmt->execute([$targetId]);
    $user = $stmt->fetch();
    if (!$user) {
        throw new InvalidArgumentException('Gebruiker niet gevonden.');
    }
    $name = (string)$user['name'];

    $pdo->beginTransaction();
    try {
        $pdo->prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?')
            ->execute([$targetId]);
        $pdo->prepare('DELETE FROM mfa_login_tokens WHERE user_id = ?')
            ->execute([$targetId]);
        $pdo->prepare('DELETE FROM active_sessions WHERE user_id = ?')
            ->execute([$targetId]);
        // Voorkom dat een eerdere account-lockout de nieuwe enroll blokkeert.
        $pdo->prepare('DELETE FROM login_attempts WHERE user_id = ?')
            ->execute([$targetId]);

        $actor = $actorId !== null ? 'beheerder #' . $actorId : 'CLI';
        logAudit(
            $pdo,
            'mfa_reset',
            'user',
            $targetId,
            "2FA van '$name' gereset door $actor; actieve sessies, MFA-login-tokens en inlogpogingen ingetrokken",
            $actorId,
        );
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    return ['user_id' => $targetId, 'name' => $name, 'enabled' => false];
}
