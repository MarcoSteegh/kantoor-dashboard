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
if (!defined('NOTES_MAX')) define('NOTES_MAX', 2000);
const REJECTION_REASON_MAX = 500;

handleApiRequest(function($method, $query, $body) {
    try {
        $user = requireAuth();
        $pdo = db();

        $action = $query['action'] ?? '';
        if ($action === 'reject') {
            return handleTaskReject($pdo, $query, $body, $user);
        }
        if ($action === 'reassign') {
            return handleTaskReassign($pdo, $query, $body, $user);
        }

        // POST — nieuw dossier
        if ($method === 'POST') {
            $error = collectErrors([
                validateString($body['title'] ?? null, 'Titel', TITLE_MAX),
                validateString($body['dossier_id'] ?? '', 'Dossiernummer', 50, false),
                validateDateFormat($body['deadline'] ?? null, 'Y-m-d', 'Deadline'),
                validateInArray($body['status'] ?? null, VALID_STATUSES, 'Status'),
            ]);
            if ($error) return error($error);

            $title = mb_substr(trim($body['title']), 0, TITLE_MAX);
            $status = $body['status'];
            $deadline = $body['deadline'];
            $rawNotes = $body['notes'] ?? '';
            $notes = is_string($rawNotes) ? mb_substr($rawNotes, 0, NOTES_MAX) : '';
            $userId = !empty($body['user_id']) ? (int)$body['user_id'] : null;
            $dossierId = $body['dossier_id'] ?? null;
 
            $stmt = $pdo->prepare('INSERT INTO tasks (title, status, deadline, user_id, notes, dossier_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)');
            $stmt->execute([$title, $status, $deadline, $userId, $notes, $dossierId, (int)$user['id']]);
            $id = (int)$pdo->lastInsertId();

            $newTask = [
                'id' => $id,
                'title' => $title,
                'status' => $status,
                'deadline' => $deadline,
                'user_id' => $userId,
                'notes' => $notes,
                'dossier_id' => $dossierId,
                'created_by' => (int)$user['id'],
                'rejected_at' => null,
                'rejected_by' => null,
                'rejection_reason' => null,
                'original_assignee' => null
            ];

            logAudit($pdo, 'create', 'task', $id, "Dossier '$title' aangemaakt (status: $status)", (int)$user['id']);

            return ok($newTask);
        }

        // PUT — dossier bijwerken
        if ($method === 'PUT') {
            $id = $query['id'] ?? null;
            if (!$id) return error('ID ontbreekt.');

            if (array_key_exists('status', $body)) {
                $error = validateInArray($body['status'], VALID_STATUSES, 'Status');
                if ($error) return error($error);
            }

            if (array_key_exists('deadline', $body)) {
                $error = validateDateFormat($body['deadline'], 'Y-m-d', 'Deadline');
                if ($error) return error($error);
            }

            $fields = [];
            $params = [];

            if (array_key_exists('title', $body)) {
                $error = validateString($body['title'] ?? '', 'Titel', TITLE_MAX);
                if ($error) return error($error);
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
            $taskStateStmt = $pdo->prepare('SELECT rejected_at FROM tasks WHERE id = ?');
            $taskStateStmt->execute([(int)$id]);
            $taskState = $taskStateStmt->fetch();
            if ($taskState && $taskState['rejected_at'] !== null) {
                // Alleen terugvallen op de standaardstatus als de gebruiker er
                // geen meegaf; anders zou de gekozen status stil overschreven
                // worden (latere toewijzing in dezelfde UPDATE wint).
                if (!array_key_exists('status', $body)) {
                    $fields[] = 'status = ?';
                    $params[] = 'In voorbereiding';
                }
                $fields[] = 'rejected_at = NULL';
                $fields[] = 'rejected_by = NULL';
                $fields[] = 'rejection_reason = NULL';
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

            if (empty($fields)) return error('Geen velden om bij te werken.');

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
            logAudit($pdo, 'update', 'task', (int)$id, $summary, (int)$user['id']);

            return ok();
        }

        // DELETE — dossier verwijderen
        if ($method === 'DELETE') {
            $id = $query['id'] ?? null;
            if (!$id) return error('ID ontbreekt.');

            $titleStmt = $pdo->prepare('SELECT title FROM tasks WHERE id = ?');
            $titleStmt->execute([(int)$id]);
            $delTask = $titleStmt->fetch();

            $stmt = $pdo->prepare('DELETE FROM tasks WHERE id = ?');
            $stmt->execute([(int)$id]);

            if ($stmt->rowCount() === 0) {
                return error('Taak niet gevonden.');
            }

            $delTitle = $delTask ? $delTask['title'] : 'onbekend';
            logAudit($pdo, 'delete', 'task', (int)$id, "Dossier '$delTitle' verwijderd", (int)$user['id']);
            return ok();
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

        // Zet IDs om naar frontend-conventies; nullable relaties blijven null.
        foreach ($rows as &$row) {
            $row['id'] = (int)$row['id'];
            $row['user_id'] = $row['user_id'] !== null ? (int)$row['user_id'] : null;
            foreach (['created_by', 'rejected_by', 'original_assignee'] as $idField) {
                $row[$idField] = $row[$idField] !== null ? (int)$row[$idField] : null;
            }
            if ($row['user'] === null) {
                $row['user'] = 'Onbekend';
            }
            $row['rejected_at'] = $row['rejected_at'] !== null ? (string)$row['rejected_at'] : null;
            $row['rejection_reason'] = $row['rejection_reason'] !== null ? (string)$row['rejection_reason'] : null;
        }
        unset($row);

        return paginated($rows, $total, $page, $limit);
    } catch (PDOException $e) {
        error_log('tasks.php DB-fout: ' . $e->getMessage());
        logAppError('tasks.php DB-fout: ' . $e->getMessage(), 'tasks');
        return error('Databasefout.');
    }
});

function handleTaskReject(PDO $pdo, array $query, array $body, array $user): array {
    $id = $query['id'] ?? null;
    if (!$id) return error('ID ontbreekt.');

    $reason = trim($body['reason'] ?? '');
    if ($reason === '') {
        return error('Reden voor weigeren is verplicht.');
    }
    if (mb_strlen($reason) > REJECTION_REASON_MAX) {
        return error('Reden mag maximaal ' . REJECTION_REASON_MAX . ' tekens zijn.');
    }

    // Huidige taak ophalen
    $stmt = $pdo->prepare('SELECT id, title, user_id, created_by, original_assignee, status, rejected_at FROM tasks WHERE id = ?');
    $stmt->execute([(int)$id]);
    $task = $stmt->fetch();

    if (!$task) return error('Taak niet gevonden.');

    if ($task['status'] === 'gereed') {
        return error('Een gereede taak kan niet worden geweigerd.');
    }
    if ($task['rejected_at'] !== null) {
        return error('Deze taak is al geweigerd.');
    }

    $creatorId = $task['created_by'] !== null ? (int)$task['created_by'] : null;

    $pdo->beginTransaction();
    try {
        // Oorspronkelijke toewijzing onthouden als original_assignee nog niet gevuld is
        $currentAssignee = $task['user_id'] !== null ? (int)$task['user_id'] : null;
        $originalAssignee = $task['original_assignee'] !== null ? (int)$task['original_assignee'] : $currentAssignee;

        $stmt = $pdo->prepare('UPDATE tasks SET rejected_at = ?, rejected_by = ?, rejection_reason = ?, original_assignee = ?, status = ?, user_id = ? WHERE id = ?');
        $stmt->execute([date('Y-m-d H:i:s'), (int)$user['id'], $reason, $originalAssignee, 'In voorbereiding', $creatorId, (int)$id]);

        logAudit($pdo, 'update', 'task', (int)$query['id'], 'Taak geweigerd: ' . mb_substr(trim($body['reason'] ?? ''), 0, 200), (int)$user['id']);

        // Notificatie aan maker sturen (indien anders dan weigerer)
        if ($creatorId && $creatorId !== (int)$user['id']) {
            // Log notificatie (kan later uitgebreid worden met e-mail/push)
            logAudit($pdo, 'create', 'task_notification', 0, "Taak #{$query['id']} geweigerd door {$user['name']}: " . mb_substr(trim($body['reason'] ?? ''), 0, 200), $creatorId);
        }

        $pdo->commit();
        return ok(['message' => 'Taak geweigerd en teruggegeven aan maker.']);
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

function handleTaskReassign(PDO $pdo, array $query, array $body, array $user): array {
    $id = $query['id'] ?? null;
    if (!$id) return error('ID ontbreekt.');

    $newUserId = $body['user_id'] ?? null;
    if ($newUserId === null || $newUserId === '') {
        return error('Nieuwe toewijzing is verplicht.');
    }
    $newUserId = (int)$newUserId;

    $reason = trim($body['reason'] ?? '');

    // Taak ophalen
    $stmt = $pdo->prepare('SELECT id, title, user_id, original_assignee, status FROM tasks WHERE id = ?');
    $stmt->execute([(int)$query['id']]);
    $task = $stmt->fetch();

    if (!$task) return error('Taak niet gevonden.');

    if ($task['status'] === 'gereed') {
        return error('Een gereede taak kan niet worden hertoegewezen.');
    }

    // Controleer of nieuwe gebruiker bestaat
    $userStmt = $pdo->prepare('SELECT id, name FROM users WHERE id = ?');
    $userStmt->execute([$newUserId]);
    $newUser = $userStmt->fetch();
    if (!$newUser) return error('Geselecteerde medewerker bestaat niet.');

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('UPDATE tasks SET user_id = ?, status = "In voorbereiding", rejected_at = NULL, rejected_by = NULL, rejection_reason = NULL WHERE id = ?');
        $stmt->execute([$newUserId, (int)$query['id']]);

        logAudit($pdo, 'update', 'task', (int)$query['id'], 'Taak hertoegewezen aan ' . $newUser['name'] . ($reason ? ': ' . $reason : ''), (int)$user['id']);

        // Notificatie aan nieuwe toewijzing
        logAudit($pdo, 'create', 'task_notification', 0, "Taak #{$query['id']} hertoegewezen aan u door {$user['name']}" . ($reason ? ': ' . $reason : ''), $newUserId);

        $pdo->commit();
        return ok(['message' => 'Taak hertoegewezen.']);
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}
