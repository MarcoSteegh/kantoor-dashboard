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
            $stmt = $pdo->query('SELECT id, name, role, extension, email FROM users ORDER BY name');
            return ok($stmt->fetchAll());
        }

        if ($method === 'POST') {
            $admin = requireAdmin();

            $extension = trim($body['extension'] ?? '');
            $email = trim($body['email'] ?? '');

            $errors = collectErrors([
                validateString($body['name'] ?? null, 'Naam', 100),
                validatePassword($body['password'] ?? null),
                $extension !== '' ? validateString($extension, 'Extensie', 20) : null,
                $email !== '' ? validateEmail($email, 'E-mail') : null,
            ]);
            if ($errors) return error($errors);

            $name = trim($body['name']);
            $passwordHash = password_hash($body['password'], PASSWORD_DEFAULT);
            $role = in_array($body['role'] ?? '', VALID_ROLES, true) ? $body['role'] : 'medewerker';

            $stmt = $pdo->prepare('INSERT INTO users (name, password_hash, role, extension, email) VALUES (?, ?, ?, ?, ?)');
            $stmt->execute([$name, $passwordHash, $role, $extension ?: null, $email ?: null]);
            $userId = (int)$pdo->lastInsertId();

            logAudit($pdo, 'create', 'user', $userId, "Gebruiker '$name' ($role) toegevoegd", (int)$admin['id']);

            return ok();
        }

        if ($method === 'PUT') {
            $admin = requireAdmin();
            $id = (int)($query['id'] ?? 0);
            if ($id <= 0) return error('Ongeldig ID.');

            $name = trim($body['name'] ?? '');
            $role = in_array($body['role'] ?? '', VALID_ROLES, true) ? $body['role'] : 'medewerker';
            $extension = trim($body['extension'] ?? '');
            $email = trim($body['email'] ?? '');

            $errors = collectErrors([
                validateString($name, 'Naam', 100),
                $extension !== '' ? validateString($extension, 'Extensie', 20) : null,
                $email !== '' ? validateEmail($email, 'E-mail') : null,
            ]);
            if ($errors) return error($errors);

            // Bestaanscontrole vóór de UPDATE: rowCount() is 0 wanneer er niets
            // wijzigt (geen MYSQL_ATTR_FOUND_ROWS), ook als de gebruiker bestaat.
            $existsStmt = $pdo->prepare('SELECT id FROM users WHERE id = ?');
            $existsStmt->execute([$id]);
            if (!$existsStmt->fetch()) return error('Gebruiker niet gevonden.');

            $stmt = $pdo->prepare('UPDATE users SET name = ?, role = ?, extension = ?, email = ? WHERE id = ?');
            $stmt->execute([$name, $role, $extension ?: null, $email ?: null, $id]);

            logAudit($pdo, 'update', 'user', $id, "Gebruiker '$name' bijgewerkt", (int)$admin['id']);
            return ok();
        }

        if ($method === 'DELETE') {
            $admin = requireAdmin();
            $id = $query['id'] ?? null;
            if (!$id || !is_numeric($id)) return error('ID ontbreekt of is ongeldig.');

            $nameStmt = $pdo->prepare('SELECT name FROM users WHERE id = ?');
            $nameStmt->execute([(int)$id]);
            $delUser = $nameStmt->fetch();

            $stmt = $pdo->prepare('DELETE FROM users WHERE id = ?');
            $stmt->execute([(int)$id]);

            if ($stmt->rowCount() === 0) return error('Medewerker niet gevonden.');

            $delName = $delUser ? $delUser['name'] : 'onbekend';
            logAudit($pdo, 'delete', 'user', (int)$id, "Gebruiker '$delName' verwijderd", (int)$admin['id']);
            return ok();
        }

        return error('Methode niet toegestaan.');
    } catch (PDOException $e) {
        error_log('users.php DB-fout: ' . $e->getMessage());
        logAppError('users.php DB-fout: ' . $e->getMessage(), 'users');
        return error('Databasefout.');
    }
});
