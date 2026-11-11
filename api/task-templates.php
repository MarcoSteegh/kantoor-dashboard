<?php
declare(strict_types=1);
// api/task-templates.php — Sjablonen voor terugkerende taken

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/validate.php';

handleApiRequest(function($method, $query, $body) {
    try {
        $user = requireAuth();
        $pdo = db();

        // GET — lijst ophalen
        if ($method === 'GET') {
            $stmt = $pdo->prepare('SELECT tt.*, u.name AS user_name FROM task_templates tt LEFT JOIN users u ON u.id = tt.user_id ORDER BY tt.name ASC');
            $stmt->execute();
            $rows = $stmt->fetchAll();
            return ok(['data' => $rows]);
        }

        // POST — nieuw sjabloon of cloneer naar nieuw jaar
        if ($method === 'POST') {
            // Cloneer sjablonen naar nieuw jaar
            if (isset($body['action']) && $body['action'] === 'clone_year') {
                $year = (int)($body['year'] ?? date('Y'));
                if ($year < 2020 || $year > 2100) return error('Ongeldig jaar.');

                $stmt = $pdo->prepare('SELECT * FROM task_templates WHERE recurrence = ? AND (last_used_year IS NULL OR last_used_year < ?)');
                $stmt->execute(['yearly', $year]);
                $templates = $stmt->fetchAll();

                $created = 0;
                foreach ($templates as $tpl) {
                    $month = (int)($tpl['deadline_month'] ?? 1);
                    $day = min((int)($tpl['deadline_day'] ?? 1), 28);
                    $deadline = sprintf('%04d-%02d-%02d', $year, $month, $day);

                    $taskStmt = $pdo->prepare('INSERT INTO tasks (title, status, deadline, user_id, notes, dossier_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)');
                    $taskStmt->execute([
                        $tpl['title'],
                        $tpl['status'],
                        $deadline,
                        $tpl['user_id'],
                        $tpl['notes'],
                        null,
                        (int)$user['id'],
                    ]);

                    $updateStmt = $pdo->prepare('UPDATE task_templates SET last_used_year = ? WHERE id = ?');
                    $updateStmt->execute([$year, $tpl['id']]);

                    $created++;
                }

                logAudit($pdo, 'create', 'task', null, "Jaarlijks klooneren: $created taken aangemaakt voor $year", (int)$user['id']);

                return ok(['created' => $created, 'year' => $year]);
            }

            // Nieuw sjabloon aanmaken
            $name = trim($body['name'] ?? '');
            $title = trim($body['title'] ?? '');
            $status = $body['status'] ?? 'In voorbereiding';
            $dossierType = $body['dossier_type'] ?? null;
            $priority = $body['priority'] ?? null;
            $userId = !empty($body['user_id']) ? (int)$body['user_id'] : null;
            $notes = trim($body['notes'] ?? '');
            $deadlineMonth = $body['deadline_month'] ?? null;
            $deadlineDay = $body['deadline_day'] ?? null;

            $errors = collectErrors([
                validateString($name, 'Naam sjabloon', 200),
                validateString($title, 'Titel', 200),
            ]);
            if ($errors) return error($errors);

            $stmt = $pdo->prepare('INSERT INTO task_templates (name, title, status, dossier_type, priority, user_id, notes, deadline_month, deadline_day, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $stmt->execute([$name, $title, $status, $dossierType, $priority, $userId, $notes, $deadlineMonth, $deadlineDay, $user['id']]);
            $id = (int)$pdo->lastInsertId();

            logAudit($pdo, 'create', 'task_template', $id, "Sjabloon '$name' aangemaakt", (int)$user['id']);

            return ok(['id' => $id]);
        }

        // PUT — sjabloon bijwerken
        if ($method === 'PUT') {
            $id = (int)($query['id'] ?? 0);
            if (!$id) return error('ID is verplicht.');

            $fields = [];
            $params = [];
            foreach (['name', 'title', 'status', 'dossier_type', 'priority', 'notes'] as $f) {
                if (array_key_exists($f, $body)) {
                    $fields[] = "$f = ?";
                    $params[] = $body[$f];
                }
            }
            if (isset($body['user_id'])) {
                $fields[] = 'user_id = ?';
                $params[] = !empty($body['user_id']) ? (int)$body['user_id'] : null;
            }
            if (isset($body['deadline_month'])) {
                $fields[] = 'deadline_month = ?';
                $params[] = $body['deadline_month'] ? (int)$body['deadline_month'] : null;
            }
            if (isset($body['deadline_day'])) {
                $fields[] = 'deadline_day = ?';
                $params[] = $body['deadline_day'] ? (int)$body['deadline_day'] : null;
            }

            if (empty($fields)) return error('Geen velden om bij te werken.');
            $params[] = $id;
            $stmt = $pdo->prepare('UPDATE task_templates SET ' . implode(', ', $fields) . ' WHERE id = ?');
            $stmt->execute($params);

            logAudit($pdo, 'update', 'task_template', $id, "Sjabloon #$id bijgewerkt", (int)$user['id']);
            return ok();
        }

        // DELETE — sjabloon verwijderen
        if ($method === 'DELETE') {
            $id = (int)($query['id'] ?? 0);
            if (!$id) return error('ID is verplicht.');

            $stmt = $pdo->prepare('SELECT id, name FROM task_templates WHERE id = ?');
            $stmt->execute([$id]);
            $tpl = $stmt->fetch();
            if (!$tpl) return error('Sjabloon niet gevonden.');

            $stmt = $pdo->prepare('DELETE FROM task_templates WHERE id = ?');
            $stmt->execute([$id]);

            logAudit($pdo, 'delete', 'task_template', $id, "Sjabloon '" . $tpl['name'] . "' verwijderd", (int)$user['id']);
            return ok();
        }

        return error('Methode niet toegestaan.');
    } catch (PDOException $e) {
        error_log('task-templates.php DB-fout: ' . $e->getMessage());
        logAppError('task-templates.php DB-fout: ' . $e->getMessage(), 'task-templates');
        return error('Databasefout.');
    }
});
