<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/Simplicate.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/sync-functions.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'POST') {
        requireAuth();
        $user = requireAuth();

        return runSync($pdo, $user);
    }

    if ($method === 'GET') {
        requireAuth();

        $limit = max(1, min((int)($query['limit'] ?? 10), 50));
        $offset = max((int)($query['offset'] ?? 0), 0);

        $stmt = $pdo->prepare('SELECT * FROM sync_log ORDER BY started_at DESC LIMIT ? OFFSET ?');
        $stmt->execute([$limit, $offset]);
        $logs = $stmt->fetchAll();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM sync_log');
        $countStmt->execute();
        $total = (int)$countStmt->fetchColumn();

        return paginated($logs, $total, $offset > 0 ? intdiv($offset, $limit) + 1 : 1, $limit);
    }

    return error('Methode niet toegestaan.');
});

/**
 * Voer de synchronisatie uit vanuit Simplicate naar de lokale database.
 */
function runSync(PDO $pdo, array $user): array {
    // Een sync kan meerdere pagina's van maximaal 100 records ophalen.
    // Geef de PHP-request daarom dezelfde ruimte als de frontend.
    @set_time_limit(300);

    try {
        $simplicate = Simplicate::fromEnv();
    } catch (\RuntimeException $e) {
        return error($e->getMessage());
    }

    // Bepaal laatste sync-tijdstip voor incrementele sync
    $lastSync = getLastSyncTime($pdo);

    // Start sync log
    $syncLogId = startSyncLog($pdo, 'simplicate');

    $recordsFetched = 0;
    $recordsCreated = 0;
    $recordsUpdated = 0;
    $recordsDeactivated = 0;

    try {
        // Sync personen
        $personsResult = $simplicate->getAllPersons($lastSync);
        if (!$personsResult['ok']) {
            throw new \RuntimeException($personsResult['error'] ?? 'Onbekende fout bij ophalen personen');
        }

        foreach ($personsResult['data'] as $person) {
            $result = syncPerson($pdo, $person);
            $recordsFetched++;
            match ($result) {
                'created' => $recordsCreated++,
                'updated' => $recordsUpdated++,
                'deactivated' => $recordsDeactivated++,
                default => null,
            };
        }

        // Sync organisaties
        $orgsResult = $simplicate->getAllOrganizations($lastSync);
        if (!$orgsResult['ok']) {
            throw new \RuntimeException($orgsResult['error'] ?? 'Onbekende fout bij ophalen organisaties');
        }

        foreach ($orgsResult['data'] as $org) {
            $result = syncOrganization($pdo, $org);
            $recordsFetched++;
            match ($result) {
                'created' => $recordsCreated++,
                'updated' => $recordsUpdated++,
                'deactivated' => $recordsDeactivated++,
                default => null,
            };
        }

        // Controleer of gedeactiveerde klanten nog openstaande taken hebben.
        $inactiveWithOpenTasks = inactiveClientsWithOpenTasks($pdo);
        $inactiveClientCount = count($inactiveWithOpenTasks);
        $openTaskCount = array_sum(array_map(static fn(array $c): int => count($c['open_tasks']), $inactiveWithOpenTasks));

        // Rond sync log af
        finishSyncLog($pdo, $syncLogId, 'completed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated);

        $auditSummary = "Sync voltooid: $recordsFetched opgehaald, $recordsCreated aangemaakt, $recordsUpdated bijgewerkt, $recordsDeactivated gedeactiveerd";
        if ($inactiveClientCount > 0) {
            $auditSummary .= "; let op: $inactiveClientCount gedeactiveerde klant(en) met $openTaskCount openstaande taak/taken";
        }
        logAudit($pdo, 'simplicate_sync', 'sync_log', $syncLogId, $auditSummary, (int)$user['id']);

        return ok([
            'sync_log_id' => $syncLogId,
            'records_fetched' => $recordsFetched,
            'records_created' => $recordsCreated,
            'records_updated' => $recordsUpdated,
            'records_deactivated' => $recordsDeactivated,
            'inactive_clients_with_open_tasks' => $inactiveWithOpenTasks,
        ]);

    } catch (\Throwable $e) {
        finishSyncLog($pdo, $syncLogId, 'failed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated, $e->getMessage());
        logAudit($pdo, 'simplicate_sync_failed', 'sync_log', $syncLogId, $e->getMessage(), (int)$user['id']);
        return error('Synchronisatie mislukt: ' . $e->getMessage());
    }
}
