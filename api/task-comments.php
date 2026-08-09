<?php
declare(strict_types=1);
// api/task-comments.php — CRUD voor taakopmerkingen

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/validate.php';

const COMMENT_TEXT_MAX = 2000;

handleApiRequest(function($method, $query, $body) {
    try {
        $user = requireAuth();
        $pdo = db();

        // GET — opmerkingen ophalen per taak
        if ($method === 'GET') {
            $taskId = (int)($query['task_id'] ?? 0);
            if (!$taskId) return error('task_id is verplicht.');

            $stmt = $pdo->prepare('SELECT tc.id, tc.task_id, tc.user_id, tc.text, tc.created_at, u.name AS user_name FROM task_comments tc LEFT JOIN users u ON u.id = tc.user_id WHERE tc.task_id = ? ORDER BY tc.created_at ASC');
            $stmt->execute([$taskId]);
            $rows = $stmt->fetchAll();

            return ok(['data' => $rows]);
        }

        // POST — nieuwe opmerking
        if ($method === 'POST') {
            $taskId = (int)($body['task_id'] ?? 0);
            $text = trim($body['text'] ?? '');

            if (!$taskId) return error('task_id is verplicht.');
            if ($text === '') return error('Tekst is verplicht.');

            $error = collectErrors([
                validateString($text, 'Opmerking', COMMENT_TEXT_MAX),
            ]);
            if ($error) return error($error);

            // Controleer of taak bestaat
            $stmt = $pdo->prepare('SELECT id FROM tasks WHERE id = ?');
            $stmt->execute([$taskId]);
            if (!$stmt->fetch()) return error('Taak niet gevonden.');

            $stmt = $pdo->prepare('INSERT INTO task_comments (task_id, user_id, text) VALUES (?, ?, ?)');
            $stmt->execute([$taskId, $user['id'], $text]);
            $id = (int)$pdo->lastInsertId();

            logAudit($pdo, 'create', 'task_comment', $id, "Opmerking op taak #$taskId door " . $user['name'], (int)$user['id']);

            return ok([
                'id' => $id,
                'task_id' => $taskId,
                'user_id' => $user['id'],
                'user_name' => $user['name'],
                'text' => $text,
                'created_at' => date('Y-m-d H:i:s'),
            ]);
        }

        // DELETE — opmerking verwijderen (eigen opmerking of admin)
        if ($method === 'DELETE') {
            $id = (int)($query['id'] ?? 0);
            if (!$id) return error('ID is verplicht.');

            $stmt = $pdo->prepare('SELECT id, user_id, task_id FROM task_comments WHERE id = ?');
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) return error('Opmerking niet gevonden.');

            $isAdmin = ($user['role'] ?? '') === 'beheerder';
            if ((int)$row['user_id'] !== (int)$user['id'] && !$isAdmin) {
                return error('Je kunt alleen je eigen opmerkingen verwijderen.');
            }

            $stmt = $pdo->prepare('DELETE FROM task_comments WHERE id = ?');
            $stmt->execute([$id]);

            logAudit($pdo, 'delete', 'task_comment', $id, "Opmerking op taak #" . $row['task_id'] . " verwijderd", (int)$user['id']);

            return ok();
        }

        return error('Methode niet toegestaan.');
    } catch (PDOException $e) {
        error_log('task-comments.php DB-fout: ' . $e->getMessage());
        logAppError('task-comments.php DB-fout: ' . $e->getMessage(), 'task-comments');
        return error('Databasefout.');
    }
});
