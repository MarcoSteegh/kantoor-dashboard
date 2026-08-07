<?php
declare(strict_types=1);
// api/import.php — importeert JSON-data uit data/ (of via git) naar MySQL
// Aanroep: php api/import.php (alleen CLI)

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'Alleen toegankelijk via CLI.']);
    exit;
}

require_once __DIR__ . '/db.php';

function readJsonSource(string $relativePath): ?array {
    // Probeer direct bestand
    $path = dirname(__DIR__) . '/' . $relativePath;
    if (file_exists($path)) {
        $content = file_get_contents($path);
        if ($content !== false) {
            $decoded = json_decode($content, true);
            return is_array($decoded) ? $decoded : null;
        }
    }
    // Fallback: probeer via git (als bestand verwijderd is maar in historie staat)
    $gitPath = str_replace('\\', '/', $relativePath);
    $cmd = sprintf('git show HEAD:%s 2>&1', escapeshellarg($gitPath));
    $content = function_exists('shell_exec') ? shell_exec($cmd) : null;
    if ($content !== null) {
        $decoded = json_decode($content, true);
        return is_array($decoded) ? $decoded : null;
    }
    return null;
}

try {
    $pdo = db();

    // Users importeren
    $users = readJsonSource('data/users.json');
    if ($users === null) {
        echo "Geen data/users.json gevonden (ook niet in git).\n";
        $users = [];
    } else {
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        // Bewaar bestaande rollen: handmatig ingestelde rollen (beheerder) mogen
        // niet terugvallen op 'medewerker' bij een herimport.
        $existingRoles = [];
        foreach ($pdo->query('SELECT id, role FROM users') as $r) {
            $existingRoles[(int)$r['id']] = (string)$r['role'];
        }
        $pdo->exec('TRUNCATE TABLE tasks');
        $pdo->exec('TRUNCATE TABLE users');
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        $stmt = $pdo->prepare('INSERT INTO users (id, name, password_hash, role) VALUES (?, ?, ?, ?)');
        foreach ($users as $u) {
            $uid = (int)$u['id'];
            $role = $u['role'] ?? 'medewerker';
            if (isset($existingRoles[$uid])) {
                $role = $existingRoles[$uid];
            }
            $stmt->execute([$uid, $u['name'], $u['password_hash'] ?? null, $role]);
        }
        $maxUserId = empty($users) ? 0 : max(array_column($users, 'id'));
        $pdo->exec("ALTER TABLE users AUTO_INCREMENT = " . ($maxUserId + 1));
        echo count($users) . " gebruikers geïmporteerd.\n";
    }

    // Tasks importeren
    $tasks = readJsonSource('data/tasks.json');
    if ($tasks === null) {
        echo "Geen data/tasks.json gevonden (ook niet in git).\n";
        $tasks = [];
    } else {
        $stmt = $pdo->prepare('INSERT INTO tasks (id, title, status, deadline, user_id, notes, dossier_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $errors = 0;
        foreach ($tasks as $t) {
            $userId = !empty($t['user_id']) ? (int)$t['user_id'] : null;
            try {
                $stmt->execute([
                    (int)$t['id'],
                    mb_substr($t['title'] ?? '', 0, 200),
                    $t['status'] ?? 'In voorbereiding',
                    $t['deadline'] ?? date('Y-m-d'),
                    $userId,
                    $t['notes'] ?? '',
                    $t['dossier_id'] ?? null
                ]);
            } catch (PDOException $e) {
                echo "  Fout bij task id={$t['id']}: {$e->getMessage()}\n";
                $errors++;
            }
        }
        $maxTaskId = empty($tasks) ? 0 : max(array_column($tasks, 'id'));
        $pdo->exec("ALTER TABLE tasks AUTO_INCREMENT = " . ($maxTaskId + 1));
        $imported = count($tasks) - $errors;
        echo "$imported taken geïmporteerd" . ($errors ? " ($errors fouten)" : "") . ".\n";
    }

    echo "Klaar!\n";
} catch (Exception $e) {
    echo "Fout: " . $e->getMessage() . "\n";
    exit(1);
}
