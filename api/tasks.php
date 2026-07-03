<?php
declare(strict_types=1);
// api/tasks.php — volledige CRUD (GET, POST, PUT, DELETE)
// Reassign verplaatst naar eigen api/reassign.php.
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';

const TITLE_MAX = 200;
const NOTES_MAX = 2000;

handleApiRequest(function($method, $query, $body) {
    try {
        requireAuth();
        $pdo = db();

        // POST — nieuw dossier
        if ($method === 'POST') {
            $error = collectErrors([
                validateString($body['title'] ?? null, 'Titel', TITLE_MAX),
                validateString($body['dossier_id'] ?? '', 'Dossiernummer', 50),
                validateDateFormat($body['deadline'] ?? null, 'Y-m-d', 'Deadline'),
                validateInArray($body['status'] ?? null, VALID_STATUSES, 'Status'),
            ]);
            if ($error) return ['ok' => false, 'error' => $error];

            $title = mb_substr(trim($body['title']), 0, TITLE_MAX);
            $status = $body['status'];
            $deadline = $body['deadline'];
            $rawNotes = $body['notes'] ?? '';
            $notes = is_string($rawNotes) ? mb_substr($rawNotes, 0, NOTES_MAX) : '';
            $userId = !empty($body['user_id']) ? (int)$body['user_id'] : null;
            $dossierId = $body['dossier_id'] ?? null;

            $stmt = $pdo->prepare('INSERT INTO tasks (title, status, deadline, user_id, notes, dossier_id) VALUES (?, ?, ?, ?, ?, ?)');
            $stmt->execute([$title, $status, $deadline, $userId, $notes, $dossierId]);
            $id = (int)$pdo->lastInsertId();

            $newTask = [
                'id' => $id,
                'title' => $title,
                'status' => $status,
                'deadline' => $deadline,
                'user_id' => $userId,
                'notes' => $notes,
                'dossier_id' => $dossierId
            ];

            logAudit($pdo, 'create', 'task', $id, "Dossier '$title' aangemaakt (status: $status)");

            return ['ok' => true, 'data' => $newTask];
        }

        // PUT — dossier bijwerken
        if ($method === 'PUT') {
            $id = $query['id'] ?? null;
            if (!$id) {
                return ['ok' => false, 'error' => 'ID ontbreekt.'];
            }

            if (array_key_exists('status', $body)) {
                $error = validateInArray($body['status'], VALID_STATUSES, 'status');
                if ($error) return ['ok' => false, 'error' => $error];
            }

            if (array_key_exists('deadline', $body)) {
                $error = validateDateFormat($body['deadline'], 'Y-m-d', 'deadline');
                if ($error) return ['ok' => false, 'error' => $error];
            }

            $fields = [];
            $params = [];

            if (array_key_exists('title', $body)) {
                $error = validateString($body['title'] ?? '', 'Titel', TITLE_MAX);
                if ($error) return ['ok' => false, 'error' => $error];
                $fields[] = 'title = ?';
                $params[] = trim($body['title']);
            }
            if (array_key_exists('status', $body)) {
                $fields[] = 'status = ?';
                $params[] = $body['status'];
            }
            if (array_key_exists('deadline', $body)) {
                $fields[] = 'deadline = ?';
                $params[] = $body['deadline'];
            }
            if (array_key_exists('user_id', $body)) {
                $fields[] = 'user_id = ?';
                $uid = $body['user_id'];
                $params[] = (is_numeric($uid) && $uid > 0) ? (int)$uid : null;
            }
            if (array_key_exists('notes', $body)) {
                $raw = $body['notes'] ?? '';
                $fields[] = 'notes = ?';
                $params[] = is_string($raw) ? mb_substr($raw, 0, NOTES_MAX) : '';
            }
            if (array_key_exists('dossier_id', $body)) {
                $fields[] = 'dossier_id = ?';
                $params[] = $body['dossier_id'];
            }

            if (empty($fields)) {
                return ['ok' => false, 'error' => 'Geen velden om bij te werken.'];
            }

            // Oude waarden ophalen voor audit-log
            $oldStmt = $pdo->prepare('SELECT title, status, deadline, user_id, notes, dossier_id FROM tasks WHERE id = ?');
            $oldStmt->execute([(int)$id]);
            $old = $oldStmt->fetch();

            $params[] = (int)$id;
            $stmt = $pdo->prepare('UPDATE tasks SET ' . implode(', ', $fields) . ' WHERE id = ?');
            $stmt->execute($params);

            $changed = [];
            if ($old && array_key_exists('title', $body) && $old['title'] !== $body['title']) {
                $changed[] = 'titel';
            }
            if ($old && array_key_exists('status', $body) && $old['status'] !== $body['status']) {
                $changed[] = 'status';
            }
            if ($old && array_key_exists('deadline', $body) && $old['deadline'] !== $body['deadline']) {
                $changed[] = 'deadline';
            }
            if ($old && array_key_exists('user_id', $body)) {
                $changed[] = 'medewerker';
            }
            $summary = $changed ? 'Dossier #' . $id . ' gewijzigd: ' . implode(', ', $changed) : 'Dossier #' . $id . ' bijgewerkt (geen zichtbare wijziging)';
            logAudit($pdo, 'update', 'task', (int)$id, $summary);

            return ['ok' => true];
        }

        // DELETE — dossier verwijderen
        if ($method === 'DELETE') {
            $id = $query['id'] ?? null;
            if (!$id) {
                return ['ok' => false, 'error' => 'ID ontbreekt.'];
            }

            $titleStmt = $pdo->prepare('SELECT title FROM tasks WHERE id = ?');
            $titleStmt->execute([(int)$id]);
            $delTask = $titleStmt->fetch();

            $stmt = $pdo->prepare('DELETE FROM tasks WHERE id = ?');
            $stmt->execute([(int)$id]);

            if ($stmt->rowCount() === 0) {
                return ['ok' => false, 'error' => 'Taak niet gevonden.'];
            }

            $delTitle = $delTask ? $delTask['title'] : 'onbekend';
            logAudit($pdo, 'delete', 'task', (int)$id, "Dossier '$delTitle' verwijderd");
            return ['ok' => true];
        }

        // GET — taken ophalen (met medewerkernaam via JOIN, met paginatie)
        $page = max(1, (int)($query['page'] ?? 1));
        $limit = min(500, max(1, (int)($query['limit'] ?? 200)));
        $offset = ($page - 1) * $limit;

        $countSql = 'SELECT COUNT(*) FROM tasks t';
        if (isset($query['dossier_id']) && $query['dossier_id'] !== '') {
            $countSql .= ' WHERE t.dossier_id = ?';
        }
        $countStmt = $pdo->prepare($countSql);
        $countParams = [];
        if (isset($query['dossier_id']) && $query['dossier_id'] !== '') {
            $countParams[] = $query['dossier_id'];
        }
        $countStmt->execute($countParams);
        $total = (int)$countStmt->fetchColumn();

        $sql = 'SELECT t.*, u.name AS user FROM tasks t LEFT JOIN users u ON t.user_id = u.id';
        $params = [];

        if (isset($query['dossier_id']) && $query['dossier_id'] !== '') {
            $sql .= ' WHERE t.dossier_id = ?';
            $params[] = $query['dossier_id'];
        }

        $sql .= ' ORDER BY t.id DESC LIMIT ? OFFSET ?';
        $params[] = $limit;
        $params[] = $offset;

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        // Zet user_id om naar string of null (frontend verwacht string uit JSON)
        foreach ($rows as &$row) {
            $row['id'] = (int)$row['id'];
            if ($row['user_id'] !== null) {
                $row['user_id'] = (string)(int)$row['user_id'];
            }
            if ($row['user'] === null) {
                $row['user'] = 'Onbekend';
            }
        }
        unset($row);

        return ['ok' => true, 'data' => $rows, 'total' => $total, 'page' => $page, 'limit' => $limit];
    } catch (PDOException $e) {
        error_log('tasks.php DB-fout: ' . $e->getMessage());
        return ['ok' => false, 'error' => 'Databasefout.'];
    }
});
