<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/log.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'GET') {
        requireAuth();
        $action = $query['action'] ?? 'list';

        if ($action === 'list') {
            $year = (int)($query['year'] ?? date('Y'));
            $userId = isset($query['user_id']) ? (int)$query['user_id'] : null;
            $clientId = isset($query['client_id']) ? (int)$query['client_id'] : null;
            $status = $query['status'] ?? '';

            $sql = "SELECT pi.*, c.name AS client_name FROM planning_items pi JOIN clients c ON c.id = pi.client_id WHERE pi.year = ?";
            $params = [$year];

            if ($userId) {
                $sql .= " AND pi.user_id = ?";
                $params[] = $userId;
            }
            if ($clientId) {
                $sql .= " AND pi.client_id = ?";
                $params[] = $clientId;
            }
            if ($status !== '') {
                $sql .= " AND pi.status = ?";
                $params[] = $status;
            }

            $sql .= " ORDER BY pi.deadline";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $items = $stmt->fetchAll();
            foreach ($items as &$item) {
                $item['id'] = (int)$item['id'];
                $item['client_id'] = (int)$item['client_id'];
                $item['user_id'] = $item['user_id'] ? (int)$item['user_id'] : null;
                $item['year'] = (int)$item['year'];
            }
            return ok($items);
        }

        if ($action === 'users') {
            $year = (int)($query['year'] ?? date('Y'));
            $stmt = $pdo->prepare("
                SELECT u.id, u.name, COUNT(pi.id) AS count 
                FROM users u 
                LEFT JOIN planning_items pi ON pi.user_id = u.id AND pi.year = ?
                GROUP BY u.id, u.name 
                ORDER BY u.name
            ");
            $stmt->execute([$year]);
            $users = $stmt->fetchAll();
            foreach ($users as &$u) {
                $u['id'] = (int)$u['id'];
                $u['count'] = (int)$u['count'];
            }
            return ok($users);
        }

        if ($action === 'clients') {
            $year = (int)($query['year'] ?? date('Y'));
            $userId = isset($query['user_id']) ? (int)$query['user_id'] : null;

            $sql = "SELECT DISTINCT c.id, c.name, c.client_number FROM clients c 
                    JOIN planning_items pi ON pi.client_id = c.id AND pi.year = ?";
            $params = [$year];
            if ($userId) {
                $sql .= " AND pi.user_id = ?";
                $params[] = $userId;
            }
            $sql .= " ORDER BY c.name";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $clients = $stmt->fetchAll();
            foreach ($clients as &$c) {
                $c['id'] = (int)$c['id'];
            }
            return ok($clients);
        }

        return error('Onbekende action.');
    }

    if ($method === 'POST') {
        $user = requireAuth();
        $clientId = (int)($body['client_id'] ?? 0);
        $year = (int)($body['year'] ?? (int)date('Y'));
        $type = $body['type'] ?? '';
        $userId = isset($body['user_id']) ? (int)$body['user_id'] : null;
        $deadline = trim($body['deadline'] ?? '');
        $status = $body['status'] ?? 'open';

        $errors = collectErrors([
            $clientId > 0 ? null : 'Klant is verplicht.',
            validateInArray($type, VALID_PLANNING_TYPES, 'Type'),
            validateInArray($status, VALID_PLANNING_STATUSES, 'Status'),
            $deadline !== '' ? null : 'Deadline is verplicht.',
        ]);
        if ($errors) return error($errors);

        $stmt = $pdo->prepare("INSERT INTO planning_items (client_id, year, type, user_id, deadline, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$clientId, $year, $type, $userId, $deadline, $status, $body['notes'] ?? '']);
        $id = (int)$pdo->lastInsertId();

        logAudit($pdo, 'create', 'planning', $id, "Planningitem $type voor client $clientId ($year) aangemaakt", (int)$user['id']);

        return ok(['id' => $id]);
    }

    if ($method === 'PUT') {
        $user = requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');

        $errors = collectErrors([
            isset($body['type']) ? validateInArray($body['type'], VALID_PLANNING_TYPES, 'Type') : null,
            isset($body['status']) ? validateInArray($body['status'], VALID_PLANNING_STATUSES, 'Status') : null,
        ]);
        if ($errors) return error($errors);

        $fields = [];
        $params = [];
        foreach (['client_id', 'year', 'type', 'user_id', 'deadline', 'status', 'notes'] as $f) {
            if (isset($body[$f])) {
                $fields[] = "$f = ?";
                $params[] = $body[$f];
            }
        }
        if (empty($fields)) return error('Geen velden om te wijzigen.');
        $params[] = $id;
        $stmt = $pdo->prepare("UPDATE planning_items SET " . implode(', ', $fields) . " WHERE id = ?");
        $stmt->execute($params);

        logAudit($pdo, 'update', 'planning', $id, "Planningitem #$id gewijzigd", (int)$user['id']);

        return ok();
    }

    if ($method === 'DELETE') {
        $user = requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');
        $stmt = $pdo->prepare("DELETE FROM planning_items WHERE id = ?");
        $stmt->execute([$id]);

        logAudit($pdo, 'delete', 'planning', $id, "Planningitem #$id verwijderd", (int)$user['id']);

        return ok();
    }

    return error('Methode niet toegestaan.');
});
