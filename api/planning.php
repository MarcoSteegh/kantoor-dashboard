<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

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
            return ['ok' => true, 'data' => $items];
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
            return ['ok' => true, 'data' => $users];
        }

        if ($action === 'clients') {
            $year = (int)($query['year'] ?? date('Y'));
            $userId = isset($query['user_id']) ? (int)$query['user_id'] : null;

            $sql = "SELECT DISTINCT c.id, c.name, c.kvk_number FROM clients c 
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
            return ['ok' => true, 'data' => $clients];
        }

        return ['ok' => false, 'error' => 'Onbekende action.'];
    }

    if ($method === 'POST') {
        requireAuth();
        $clientId = (int)($body['client_id'] ?? 0);
        $year = (int)($body['year'] ?? (int)date('Y'));
        $type = $body['type'] ?? '';
        $userId = isset($body['user_id']) ? (int)$body['user_id'] : null;
        $deadline = trim($body['deadline'] ?? '');
        $status = $body['status'] ?? 'open';

        $validTypes = ['jaarrekening','deponering','ib','vpb','btw_q1','btw_q2','btw_q3','btw_q4'];
        $validStatuses = ['open','bezig','gereed'];
        if (!in_array($type, $validTypes)) return ['ok' => false, 'error' => 'Ongeldig type.'];
        if (!in_array($status, $validStatuses)) return ['ok' => false, 'error' => 'Ongeldige status.'];
        if ($clientId <= 0) return ['ok' => false, 'error' => 'Ongeldige klant.'];
        if ($deadline === '') return ['ok' => false, 'error' => 'Deadline is verplicht.'];

        $stmt = $pdo->prepare("INSERT INTO planning_items (client_id, year, type, user_id, deadline, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$clientId, $year, $type, $userId, $deadline, $status, $body['notes'] ?? '']);
        return ['ok' => true, 'id' => (int)$pdo->lastInsertId()];
    }

    if ($method === 'PUT') {
        requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return ['ok' => false, 'error' => 'Ongeldig ID.'];

        $validTypes = ['jaarrekening','deponering','ib','vpb','btw_q1','btw_q2','btw_q3','btw_q4'];
        $validStatuses = ['open','bezig','gereed'];
        if (isset($body['type']) && !in_array($body['type'], $validTypes)) return ['ok' => false, 'error' => 'Ongeldig type.'];
        if (isset($body['status']) && !in_array($body['status'], $validStatuses)) return ['ok' => false, 'error' => 'Ongeldige status.'];

        $fields = [];
        $params = [];
        foreach (['client_id', 'year', 'type', 'user_id', 'deadline', 'status', 'notes'] as $f) {
            if (isset($body[$f])) {
                $fields[] = "$f = ?";
                $params[] = $body[$f];
            }
        }
        if (empty($fields)) return ['ok' => false, 'error' => 'Geen velden om te wijzigen.'];
        $params[] = $id;
        $stmt = $pdo->prepare("UPDATE planning_items SET " . implode(', ', $fields) . " WHERE id = ?");
        $stmt->execute($params);
        return ['ok' => true];
    }

    if ($method === 'DELETE') {
        requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return ['ok' => false, 'error' => 'Ongeldig ID.'];
        $stmt = $pdo->prepare("DELETE FROM planning_items WHERE id = ?");
        $stmt->execute([$id]);
        return ['ok' => true];
    }

    return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
});
