<?php
declare(strict_types=1);
// api/check-client-number — Controleer of een klantnummer al bestaat
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';

handleApiRequest(function ($method, $query) {
    $user = requireAuth();
    if ($method !== 'GET') return error('Alleen GET wordt ondersteund.');

    $num = trim($query['client_number'] ?? '');
    if ($num === '') return ok(['exists' => false]);

    $pdo = db();
    $stmt = $pdo->prepare('SELECT id, name FROM clients WHERE client_number = ? LIMIT 1');
    $stmt->execute([$num]);
    $row = $stmt->fetch();

    if ($row) {
        return ok(['exists' => true, 'name' => $row['name'], 'id' => (int) $row['id']]);
    }
    return ok(['exists' => false]);
});
