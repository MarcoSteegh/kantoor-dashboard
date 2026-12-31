<?php
// CLI: php scripts/reset-mfa.php <naam>
// Trek de 2FA van een medewerker in (bijv. verloren/vervangen telefoon).
// Bij de volgende login stelt de medewerker zelf een nieuwe 2FA in.

declare(strict_types=1);

require_once __DIR__ . '/../api/mfa-reset-lib.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    echo "Alleen via CLI.\n";
    exit(1);
}

$name = trim($argv[1] ?? '');
if ($name === '') {
    echo "Gebruik: php scripts/reset-mfa.php <naam>\n";
    exit(1);
}

try {
    $pdo = db();
    $stmt = $pdo->prepare('SELECT id, name FROM users WHERE name = ?');
    $stmt->execute([$name]);
    $user = $stmt->fetch();
    if (!$user) {
        echo "Gebruiker '$name' niet gevonden.\n";
        exit(1);
    }

    resetUserMfa($pdo, (int)$user['id'], null);
    echo "2FA voor '" . $user['name'] . "' gereset. Actieve sessies en MFA-login-tokens zijn ingetrokken.\n";
    echo "Bij de volgende login stelt deze gebruiker een nieuwe 2FA in.\n";
} catch (Throwable $e) {
    echo 'Fout: ' . $e->getMessage() . "\n";
    exit(1);
}
