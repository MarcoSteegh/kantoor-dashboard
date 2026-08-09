<?php
declare(strict_types=1);
// api/reassign.php — herkoppel dossiers van ene medewerker naar andere

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/validate.php';

handleApiRequest(function($method, $query, $body) {
    try {
        if ($method !== 'POST') return error('Methode niet toegestaan.');

        $admin = requireAdmin();
        $userId = (int)$admin['id'];
        $fromId = (int)($body['from_user_id'] ?? 0);
        $toId = (int)($body['to_user_id'] ?? 0);

        if (!$fromId || !$toId) {
            return error('from_user_id en to_user_id zijn verplicht.');
        }
        if ($fromId === $toId) {
            return error('from_user_id en to_user_id mogen niet gelijk zijn.');
        }

        $pdo = db();

        $fromErr = validateExists($pdo, 'users', 'id', $fromId, 'Brongebruiker');
        $toErr = validateExists($pdo, 'users', 'id', $toId, 'Doelgebruiker');
        if ($fromErr || $toErr) {
            return error(trim(($fromErr ?? '') . ' ' . ($toErr ?? '')));
        }

        $stmt = $pdo->prepare('UPDATE tasks SET user_id = ? WHERE user_id = ?');
        $stmt->execute([$toId, $fromId]);
        $taskCount = $stmt->rowCount();

        $stmt = $pdo->prepare('UPDATE planning_items SET user_id = ? WHERE user_id = ?');
        $stmt->execute([$toId, $fromId]);
        $planCount = $stmt->rowCount();

        logAudit($pdo, 'reassign', 'user', $fromId, "Dossiers herkoppeld van gebruiker $fromId naar $toId door #$userId ($taskCount taken, $planCount planningitems)", $userId);

        return ok(['bijgewerkt' => $taskCount + $planCount]);
    } catch (PDOException $e) {
        error_log('reassign.php DB-fout: ' . $e->getMessage());
        logAppError('reassign.php DB-fout: ' . $e->getMessage(), 'reassign');
        return error('Databasefout.');
    }
});
