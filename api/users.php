<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';

handleApiRequest(function($method, $query, $body) {
    try {
        requireAuth();
        $pdo = db();

        if ($method === 'GET') {
            $stmt = $pdo->query('SELECT id, name FROM users ORDER BY name');
            return ['ok' => true, 'data' => $stmt->fetchAll()];
        }

        if ($method === 'POST') {
            requireAdmin();

            $error = collectErrors([
                validateString($body['name'] ?? null, 'Naam', 100),
            ]);
            if ($error) return ['ok' => false, 'error' => $error];

            $name = trim($body['name']);
            $password = $body['password'] ?? '';
            if (strlen($password) < 4) {
                return ['ok' => false, 'error' => 'Wachtwoord moet minimaal 4 tekens bevatten.'];
            }
            $passwordHash = password_hash($password, PASSWORD_DEFAULT);
            $role = in_array($body['role'] ?? '', VALID_ROLES, true) ? $body['role'] : 'medewerker';

            $stmt = $pdo->prepare('INSERT INTO users (name, password_hash, role) VALUES (?, ?, ?)');
            $stmt->execute([$name, $passwordHash, $role]);
            $userId = (int)$pdo->lastInsertId();

            logAudit($pdo, 'create', 'user', $userId, "Gebruiker '$name' ($role) toegevoegd");

            return ['ok' => true];
        }

        if ($method === 'DELETE') {
            requireAdmin();
            $id = $query['id'] ?? null;
            if (!$id || !is_numeric($id)) {
                return ['ok' => false, 'error' => 'ID ontbreekt of is ongeldig.'];
            }

            $nameStmt = $pdo->prepare('SELECT name FROM users WHERE id = ?');
            $nameStmt->execute([(int)$id]);
            $delUser = $nameStmt->fetch();

            $stmt = $pdo->prepare('DELETE FROM users WHERE id = ?');
            $stmt->execute([(int)$id]);

            if ($stmt->rowCount() === 0) {
                return ['ok' => false, 'error' => 'Medewerker niet gevonden.'];
            }

            $delName = $delUser ? $delUser['name'] : 'onbekend';
            logAudit($pdo, 'delete', 'user', (int)$id, "Gebruiker '$delName' verwijderd");
            return ['ok' => true];
        }

        return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
    } catch (PDOException $e) {
        error_log('users.php DB-fout: ' . $e->getMessage());
        return ['ok' => false, 'error' => 'Databasefout.'];
    }
});
