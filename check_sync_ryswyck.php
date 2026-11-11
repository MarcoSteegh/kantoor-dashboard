<?php
echo "Start\n";
require __DIR__ . '/api/db.php';
echo "db OK\n";
$pdo = db();

require __DIR__ . '/api/auth.php';
echo "auth OK\n";

require __DIR__ . '/api/Simplicate.php';
echo "Simplicate OK\n";

$simplicate = Simplicate::fromEnv();
echo "fromEnv OK\n";

// Check Ryswyck BEFORE sync
$stmt = $pdo->prepare("SELECT name, updated_at FROM clients WHERE name LIKE '%Ryswyck%'");
$stmt->execute();
$before = $stmt->fetchAll(PDO::FETCH_ASSOC);
echo "\n=== Ryswyck BEFORE sync ===\n";
foreach ($before as $row) {
    echo "  " . $row['name'] . " | updated_at: " . $row['updated_at'] . "\n";
}

// Force full sync (no incremental filter)
$lastSync = null;
$syncLogId = startSyncLog($pdo, 'simplicate');
echo "\nSyncLogId: $syncLogId\n";

$recordsFetched = 0;
$recordsCreated = 0;
$recordsUpdated = 0;
$recordsDeactivated = 0;

$personsResult = $simplicate->getAllPersons($lastSync);
if (!$personsResult['ok']) {
    echo "getAllPersons FAIL: " . ($personsResult['error'] ?? 'unknown') . "\n";
    exit(1);
}

foreach ($personsResult['data'] as $person) {
    $result = syncPerson($pdo, $person);
    $recordsFetched++;
    if ($result === 'created') $recordsCreated++;
    elseif ($result === 'updated') $recordsUpdated++;
    elseif ($result === 'deactivated') $recordsDeactivated++;
}

$orgsResult = $simplicate->getAllOrganizations($lastSync);
if (!$orgsResult['ok']) {
    echo "getAllOrganizations FAIL: " . ($orgsResult['error'] ?? 'unknown') . "\n";
    exit(1);
}

foreach ($orgsResult['data'] as $org) {
    $result = syncOrganization($pdo, $org);
    $recordsFetched++;
    if ($result === 'created') $recordsCreated++;
    elseif ($result === 'updated') $recordsUpdated++;
    elseif ($result === 'deactivated') $recordsDeactivated++;
}

finishSyncLog($pdo, $syncLogId, 'completed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated);

echo "\n=== Sync result ===\n";
echo "Fetched: $recordsFetched | Created: $recordsCreated | Updated: $recordsUpdated | Deactivated: $recordsDeactivated\n";

// Check Ryswyck AFTER sync
$stmt = $pdo->prepare("SELECT name, updated_at FROM clients WHERE name LIKE '%Ryswyck%'");
$stmt->execute();
$after = $stmt->fetchAll(PDO::FETCH_ASSOC);
echo "\n=== Ryswyck AFTER sync ===\n";
foreach ($after as $row) {
    echo "  " . $row['name'] . " | updated_at: " . $row['updated_at'] . "\n";
}

echo "\nALL OK\n";
