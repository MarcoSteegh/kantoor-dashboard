<?php
declare(strict_types=1);
// api/errors.php — foutmeldingen uit app_log afhandelen (alleen beheerders).
// POST: markeer een foutmelding als opgelost ('resolve') of heropen ('reopen').
// Overzicht en recente fouten komen uit api/health.php.

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/log.php';

handleApiRequest(function ($method, $query, $body) {
    if ($method !== 'POST') return error('Methode niet toegestaan.');
    $user = requireAdmin();

    $action = trim((string)($body['action'] ?? ''));
    if (!in_array($action, ['resolve', 'reopen'], true)) {
        return error('Ongeldige actie.');
    }
    $id = (int)($body['id'] ?? 0);
    if ($id <= 0) {
        return error('Ongeldig ID.');
    }

    $pdo = db();
    $stmt = $pdo->prepare('SELECT id FROM app_log WHERE id = ?');
    $stmt->execute([$id]);
    if (!$stmt->fetch()) {
        return error('Foutmelding niet gevonden.');
    }

    if ($action === 'resolve') {
        $stmt = $pdo->prepare('UPDATE app_log SET resolved_at = ?, resolved_by = ? WHERE id = ?');
        $stmt->execute([date('Y-m-d H:i:s'), (int)$user['id'], $id]);
        logAudit($pdo, 'error_resolve', 'app_log', $id, 'Foutmelding als opgelost gemarkeerd', (int)$user['id']);
    } else {
        $stmt = $pdo->prepare('UPDATE app_log SET resolved_at = NULL, resolved_by = NULL WHERE id = ?');
        $stmt->execute([$id]);
        logAudit($pdo, 'error_reopen', 'app_log', $id, 'Foutmelding heropend', (int)$user['id']);
    }

    $stmt = $pdo->prepare('SELECT resolved_at FROM app_log WHERE id = ?');
    $stmt->execute([$id]);
    $resolvedAt = $stmt->fetchColumn();

    return ok([
        'id' => $id,
        'resolved' => $resolvedAt !== null && $resolvedAt !== false,
        'resolved_at' => $resolvedAt !== null && $resolvedAt !== false ? (string)$resolvedAt : null,
    ]);
});
