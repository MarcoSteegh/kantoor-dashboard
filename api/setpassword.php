<?php
// CLI: php api/setpassword.php <naam> <wachtwoord> [rol]
// Voorbeeld: php api/setpassword.php Marco geheim beheerder

declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/validate.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    echo "Alleen via CLI.\n";
    exit(1);
}

$name = $argv[1] ?? '';
$password = $argv[2] ?? '';
$role = $argv[3] ?? null;

if ($name === '' || $password === '') {
    echo "Gebruik: php api/setpassword.php <naam> <wachtwoord> [rol]\n";
    exit(1);
}
$pwError = validatePassword($password);
if ($pwError !== null) {
    echo $pwError . "\n";
    exit(1);
}

$hash = password_hash($password, PASSWORD_DEFAULT);

try {
    $pdo = db();

    if ($role && in_array($role, ['beheerder', 'medewerker', 'senior_goedkeurder'], true)) {
        $stmt = $pdo->prepare('UPDATE users SET password_hash = ?, role = ? WHERE name = ?');
        $stmt->execute([$hash, $role, $name]);
    } else {
        $stmt = $pdo->prepare('UPDATE users SET password_hash = ? WHERE name = ?');
        $stmt->execute([$hash, $name]);
    }

    if ($stmt->rowCount() === 0) {
        echo "Gebruiker '$name' niet gevonden.\n";
        exit(1);
    }

    // Verwijder alle sessies voor deze gebruiker na wachtwoord wijziging
    $userIdStmt = $pdo->prepare('SELECT id FROM users WHERE name = ?');
    $userIdStmt->execute([$name]);
    $userId = $userIdStmt->fetchColumn();
    if ($userId) {
        $delStmt = $pdo->prepare('DELETE FROM active_sessions WHERE user_id = ?');
        $delStmt->execute([(int)$userId]);
    }

    echo "Wachtwoord ingesteld voor '$name'" . ($role ? " (rol: $role)" : '') . ".\n";
} catch (Exception $e) {
    echo "Fout: " . $e->getMessage() . "\n";
    exit(1);
}
