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
            $user = requireAuth();
            $page = max(1, (int)($query['page'] ?? 1));
            $limit = min(100, max(1, (int)($query['limit'] ?? 50)));
            $offset = ($page - 1) * $limit;

            $filterUser = isset($query['user_id']) ? (int)$query['user_id'] : null;

            $where = '';
            $params = [];
            if ($filterUser) {
                $where = 'WHERE al.user_id = ?';
                $params[] = $filterUser;
            }

            $countStmt = $pdo->prepare("SELECT COUNT(*) FROM audit_log al $where");
            $countStmt->execute($params);
            $count = (int) $countStmt->fetchColumn();

            $sql = "SELECT al.*, u.name AS user_name FROM audit_log al LEFT JOIN users u ON u.id = al.user_id $where ORDER BY al.created_at DESC LIMIT ? OFFSET ?";
            $stmt = $pdo->prepare($sql);
            $allParams = array_merge($params, [$limit, $offset]);
            $stmt->execute($allParams);
            $rows = $stmt->fetchAll();

            return paginated($rows, (int)$count, $page, $limit);
        }

        if ($method === 'DELETE') {
            $admin = requireAdmin();

            $stmt = $pdo->query('SELECT COUNT(*) FROM audit_log');
            $oldCount = (int)$stmt->fetchColumn();

            $adminName = $admin['name'];
            $pdo->exec('DELETE FROM audit_log');

            logAudit($pdo, 'delete', 'audit_log', null, "Auditlogboek gewist door $adminName ($oldCount regels verwijderd)", (int)$admin['id']);

            return ok(['verwijderd' => $oldCount]);
        }

        return error('Methode niet toegestaan.');
    } catch (PDOException $e) {
        error_log('audit.php DB-fout: ' . $e->getMessage());
        logAppError('audit.php DB-fout: ' . $e->getMessage(), 'audit');
        return error('Databasefout.');
    }
});
