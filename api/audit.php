<?php
declare(strict_types=1);
// api/audit.php — raadplegen en wissen van logboek

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/log.php';

handleApiRequest(function($method, $query, $body) {
    try {
        $pdo = db();
        cleanupOldRecords($pdo, 'audit_log');

        if ($method === 'GET') {
            requireAuth();
            $page = max(1, (int)($query['page'] ?? 1));
            $limit = min(100, max(1, (int)($query['limit'] ?? 50)));
            $offset = ($page - 1) * $limit;

            $stmt = $pdo->prepare('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ? OFFSET ?');
            $stmt->execute([$limit, $offset]);
            $rows = $stmt->fetchAll();

            $count = $pdo->query('SELECT COUNT(*) FROM audit_log')->fetchColumn();

            return [
                'ok' => true,
                'data' => $rows,
                'total' => (int)$count,
                'page' => $page,
                'limit' => $limit
            ];
        }

        if ($method === 'DELETE') {
            $admin = requireAdmin();

            $stmt = $pdo->query('SELECT COUNT(*) FROM audit_log');
            $oldCount = (int)$stmt->fetchColumn();

            $adminName = $admin['name'];
            $pdo->exec('DELETE FROM audit_log');

            logAudit($pdo, 'delete', 'audit_log', null, "Auditlogboek gewist door $adminName ($oldCount regels verwijderd)");

            return ['ok' => true, 'data' => ['verwijderd' => $oldCount]];
        }

        return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
    } catch (PDOException $e) {
        error_log('audit.php DB-fout: ' . $e->getMessage());
        return ['ok' => false, 'error' => 'Databasefout.'];
    }
});
