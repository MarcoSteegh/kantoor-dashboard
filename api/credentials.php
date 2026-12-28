<?php
declare(strict_types=1);
// api/credentials.php — CRUD voor inloggegevens (versleuteld)
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/crypto.php';
require_once __DIR__ . '/credential-rotation.php';

const SITE_NAME_MAX = 200;
const URL_MAX = 500;
const USERNAME_MAX = 200;
if (!defined('NOTES_MAX')) define('NOTES_MAX', 2000);
const VALID_CATEGORIES = ['overheid', 'software', 'hosting', 'fiscaal', 'accountancy', 'juridisch', 'overig'];

handleApiRequest(function ($method, $query, $body) {
    try {
        $user = requireAuth();
        $pdo = db();

        // GET password — specifiek wachtwoord ophalen (alleen met id)
        if ($method === 'GET' && isset($query['action']) && $query['action'] === 'password') {
            $id = (int) ($query['id'] ?? 0);
            if (!$id) return error('ID ontbreekt.');

            $stmt = $pdo->prepare('SELECT password_encrypted FROM credentials WHERE id = ?');
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) return error('Inloggegegevens niet gevonden.');

            $password = decryptPassword($row['password_encrypted']);
            return ok(['password' => $password]);
        }

        // GET — lijst ophalen
        if ($method === 'GET') {
            $search = $query['search'] ?? '';
            $category = $query['category'] ?? '';

            $where = [];
            $params = [];

            if ($search !== '') {
                $where[] = '(site_name LIKE ? OR username LIKE ? OR notes LIKE ?)';
                $like = '%' . $search . '%';
                $params[] = $like;
                $params[] = $like;
                $params[] = $like;
            }
            if ($category !== '' && in_array($category, VALID_CATEGORIES, true)) {
                $where[] = 'category = ?';
                $params[] = $category;
            }

            $whereSql = $where ? 'WHERE ' . implode(' AND ', $where) : '';

            $stmt = $pdo->prepare("SELECT COUNT(*) FROM credentials $whereSql");
            $stmt->execute($params);
            $total = (int) $stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT id, site_name, url, username, password_encrypted, category, notes, created_by, created_at, updated_at, password_changed_at FROM credentials $whereSql ORDER BY site_name ASC");
            $stmt->execute($params);
            $rows = $stmt->fetchAll();

            $data = array_map(function ($row) {
                $rotation = credential_rotation_status($row['password_changed_at'], CREDENTIAL_ROTATION_MONTHS);
                return [
                    'id' => (int) $row['id'],
                    'site_name' => $row['site_name'],
                    'url' => $row['url'],
                    'username' => $row['username'],
                    'category' => $row['category'],
                    'notes' => $row['notes'],
                    'created_by' => $row['created_by'] ? (int) $row['created_by'] : null,
                    'created_at' => $row['created_at'],
                    'updated_at' => $row['updated_at'],
                    'password_changed_at' => $row['password_changed_at'],
                    'rotation' => $rotation,
                ];
            }, $rows);

            return ok(['data' => $data, 'total' => $total]);
        }

        // POST — nieuw
        if ($method === 'POST') {
            $error = collectErrors([
                validateString($body['site_name'] ?? null, 'Site', SITE_NAME_MAX),
                validateString($body['username'] ?? null, 'Gebruikersnaam', USERNAME_MAX),
                validateString($body['password'] ?? null, 'Wachtwoord', 500),
            ]);
            if ($error) return error($error);

            $siteName = mb_substr(trim($body['site_name']), 0, SITE_NAME_MAX);
            $url = isset($body['url']) ? mb_substr(trim($body['url']), 0, URL_MAX) : null;
            $username = mb_substr(trim($body['username']), 0, USERNAME_MAX);
            $password = $body['password'];
            $category = in_array($body['category'] ?? '', VALID_CATEGORIES, true) ? $body['category'] : 'overig';
            $notes = isset($body['notes']) ? mb_substr(trim($body['notes']), 0, NOTES_MAX) : null;

            $encrypted = encryptPassword($password);

            $stmt = $pdo->prepare('INSERT INTO credentials (site_name, url, username, password_encrypted, category, notes, created_by, password_changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())');
            $stmt->execute([$siteName, $url, $username, $encrypted, $category, $notes, $user['id']]);
            $id = (int) $pdo->lastInsertId();

            logAudit($pdo, 'create', 'credential', $id, "Inlog '$siteName' aangemaakt", (int)$user['id']);

            return ok([
                'id' => $id,
                'site_name' => $siteName,
                'url' => $url,
                'username' => $username,
                'category' => $category,
                'notes' => $notes,
            ]);
        }

        // PUT — bijwerken
        if ($method === 'PUT') {
            $id = (int) ($query['id'] ?? 0);
            if (!$id) return error('ID ontbreekt.');

            $password = $body['password'] ?? null;
            $passwordProvided = $password !== null && $password !== '';
            if ($passwordProvided) {
                $error = validateString($password, 'Wachtwoord', 500);
                if ($error) return error($error);
            }

            $error = collectErrors([
                validateString($body['site_name'] ?? null, 'Site', SITE_NAME_MAX),
                validateString($body['username'] ?? null, 'Gebruikersnaam', USERNAME_MAX),
            ]);
            if ($error) return error($error);

            $siteName = mb_substr(trim($body['site_name']), 0, SITE_NAME_MAX);
            $url = isset($body['url']) ? mb_substr(trim($body['url']), 0, URL_MAX) : null;
            $username = mb_substr(trim($body['username']), 0, USERNAME_MAX);
            $category = in_array($body['category'] ?? '', VALID_CATEGORIES, true) ? $body['category'] : 'overig';
            $notes = isset($body['notes']) ? mb_substr(trim($body['notes']), 0, NOTES_MAX) : null;

            $exists = $pdo->prepare('SELECT id FROM credentials WHERE id = ?');
            $exists->execute([$id]);
            if (!$exists->fetch()) return error('Inloggegegevens niet gevonden.');

            if ($passwordProvided) {
                $encrypted = encryptPassword($password);
                $stmt = $pdo->prepare('UPDATE credentials SET site_name = ?, url = ?, username = ?, password_encrypted = ?, category = ?, notes = ?, password_changed_at = NOW() WHERE id = ?');
                $stmt->execute([$siteName, $url, $username, $encrypted, $category, $notes, $id]);
            } else {
                $stmt = $pdo->prepare('UPDATE credentials SET site_name = ?, url = ?, username = ?, category = ?, notes = ? WHERE id = ?');
                $stmt->execute([$siteName, $url, $username, $category, $notes, $id]);
            }

            logAudit($pdo, 'update', 'credential', $id, "Inlog '$siteName' bijgewerkt", (int)$user['id']);

            return ok([
                'id' => $id,
                'site_name' => $siteName,
                'url' => $url,
                'username' => $username,
                'category' => $category,
                'notes' => $notes,
            ]);
        }

        // DELETE
        if ($method === 'DELETE') {
            $id = (int) ($query['id'] ?? 0);
            if (!$id) return error('ID ontbreekt.');

            $stmt = $pdo->prepare('SELECT id, site_name FROM credentials WHERE id = ?');
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) return error('Inloggegegevens niet gevonden.');

            $stmt = $pdo->prepare('DELETE FROM credentials WHERE id = ?');
            $stmt->execute([$id]);

            logAudit($pdo, 'delete', 'credential', $id, "Inlog '" . $row['site_name'] . "' verwijderd", (int)$user['id']);

            return ok();
        }

        return error('Ongeldige HTTP-methode.');
    } catch (Exception $e) {
        error_log('Credentials API fout: ' . $e->getMessage());
        logAppError('Credentials API fout: ' . $e->getMessage(), 'credentials');
        return error('Er is een fout opgetreden.');
    }
});
