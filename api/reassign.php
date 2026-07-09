<?php
declare(strict_types=1);
// api/reassign.php — herkoppel dossiers van ene medewerker naar andere

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/log.php';

handleApiRequest(function($method, $query, $body) {
    try {
        if ($method !== 'POST') {
            return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
        }

        requireAdmin();
        $userId = (int)($_SESSION['user_id'] ?? 0);
        $fromId = (int)($body['from_user_id'] ?? 0);
        $toId = (int)($body['to_user_id'] ?? 0);

        if (!$fromId || !$toId) {
            return ['ok' => false, 'error' => 'from_user_id en to_user_id zijn verplicht.'];
        }
        if ($fromId === $toId) {
            return ['ok' => false, 'error' => 'from_user_id en to_user_id mogen niet gelijk zijn.'];
        }

        $pdo = db();

        $stmt = $pdo->prepare('UPDATE tasks SET user_id = ? WHERE user_id = ?');
        $stmt->execute([$toId, $fromId]);
        $taskCount = $stmt->rowCount();

        $stmt = $pdo->prepare('UPDATE planning_items SET user_id = ? WHERE user_id = ?');
        $stmt->execute([$toId, $fromId]);
        $planCount = $stmt->rowCount();

        logAudit($pdo, 'reassign', 'user', $fromId, "Dossiers herkoppeld van gebruiker $fromId naar $toId door #$userId ($taskCount taken, $planCount planningitems)");

        return ['ok' => true, 'data' => ['bijgewerkt' => $taskCount + $planCount]];
    } catch (PDOException $e) {
        error_log('reassign.php DB-fout: ' . $e->getMessage());
        return ['ok' => false, 'error' => 'Databasefout.'];
    }
});
