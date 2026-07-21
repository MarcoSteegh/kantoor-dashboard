<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/ThreeCX.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'POST') {
        requireAuth();
        $user = currentUser();
        if (!$user) return error('Niet ingelogd.');

        $phoneNumber = trim($body['phone_number'] ?? '');
        $clientId = (int)($body['client_id'] ?? 0);

        if ($phoneNumber === '') return error('Telefoonnummer is verplicht.');

        $errors = collectErrors([
            validateString($phoneNumber, 'Telefoonnummer', 50),
        ]);
        if ($errors) return error($errors);

        $userId = (int)$user['id'];

        $stmt = $pdo->prepare('SELECT extension FROM users WHERE id = ?');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        if (!$row || empty($row['extension'])) {
            return error('Geen 3CX-extensie ingesteld voor jouw account. Vraag de beheerder.');
        }
        $extension = $row['extension'];

        $logStmt = $pdo->prepare('INSERT INTO call_log (user_id, client_id, phone_number, extension, status) VALUES (?, ?, ?, ?, ?)');
        $logStmt->execute([$userId, $clientId ?: null, $phoneNumber, $extension, 'initiated']);
        $callLogId = (int)$pdo->lastInsertId();

        try {
            $threecx = ThreeCX::fromEnv($extension);
            $result = $threecx->makeCall($phoneNumber);

            if ($result['ok']) {
                $pdo->prepare('UPDATE call_log SET status = ? WHERE id = ?')->execute(['ringing', $callLogId]);
                logAudit($pdo, 'call', 'call_log', $callLogId, "Gestart: $phoneNumber via extensie $extension");
                return ok(['call_log_id' => $callLogId, 'status' => 'ringing']);
            } else {
                $pdo->prepare('UPDATE call_log SET status = ? WHERE id = ?')->execute(['failed', $callLogId]);
                logAudit($pdo, 'call_failed', 'call_log', $callLogId, $result['error'] ?? 'Onbekende fout');
                return error($result['error'] ?? '3CX API fout');
            }
        } catch (\RuntimeException $e) {
            $pdo->prepare('UPDATE call_log SET status = ? WHERE id = ?')->execute(['failed', $callLogId]);
            logAudit($pdo, 'call_failed', 'call_log', $callLogId, $e->getMessage());
            return error('3CX niet geconfigureerd: ' . $e->getMessage());
        }
    }

    if ($method === 'GET') {
        requireAuth();
        $user = currentUser();
        if (!$user) return error('Niet ingelogd.');

        $userId = (int)$user['id'];
        $limit = min((int)($query['limit'] ?? 50), 200);
        $offset = max((int)($query['offset'] ?? 0), 0);

        $stmt = $pdo->prepare('SELECT cl.*, c.name AS client_name FROM call_log cl LEFT JOIN clients c ON c.id = cl.client_id WHERE cl.user_id = ? ORDER BY cl.started_at DESC LIMIT ? OFFSET ?');
        $stmt->execute([$userId, $limit, $offset]);
        $calls = $stmt->fetchAll();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM call_log WHERE user_id = ?');
        $countStmt->execute([$userId]);
        $total = (int)$countStmt->fetchColumn();

        return ok($calls, ['total' => $total]);
    }

    return error('Methode niet toegestaan.');
});
