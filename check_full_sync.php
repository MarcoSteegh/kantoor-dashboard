<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

require __DIR__ . '/api/db.php';
require __DIR__ . '/api/auth.php';
require __DIR__ . '/api/Simplicate.php';
require __DIR__ . '/api/log.php';
require __DIR__ . '/api/sync-functions.php';

$pdo = db();
echo "DB OK\n";

$simplicate = Simplicate::fromEnv();
echo "fromEnv OK\n";

// Force full sync (no incremental filter)
$lastSync = null;
echo "LastSync forced to: null (full sync)\n";

$syncLogId = startSyncLog($pdo, 'simplicate');
echo "SyncLogId: $syncLogId\n";

$recordsFetched = 0;
$recordsCreated = 0;
$recordsUpdated = 0;
$recordsDeactivated = 0;

try {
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

    finishSyncLog($pdo, $syncLogId, 'completed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated);

    echo "Sync voltooid: $recordsFetched opgehaald, $recordsCreated aangemaakt, $recordsUpdated bijgewerkt, $recordsDeactivated gedeactiveerd\n";
    echo "ALL OK\n";
} catch (\Throwable $e) {
    finishSyncLog($pdo, $syncLogId, 'failed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated, $e->getMessage());
    echo "FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}
