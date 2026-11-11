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

// Simulate fromEnv
try {
    $simplicate = Simplicate::fromEnv();
    echo "fromEnv OK: " . get_class($simplicate) . "\n";
} catch (\Throwable $e) {
    echo "fromEnv FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

// Test lastSync
$lastSync = getLastSyncTime($pdo);
echo "lastSync: " . ($lastSync ?? 'null') . "\n";

// Test startSyncLog
$syncLogId = startSyncLog($pdo, 'simplicate');
echo "syncLogId: $syncLogId\n";

// Test getAllPersons
$result = $simplicate->getAllPersons($lastSync);
echo "getAllPersons ok: " . var_export($result['ok'], true) . "\n";
if (!$result['ok']) {
    echo "getAllPersons error: " . ($result['error'] ?? 'unknown') . "\n";
}

// Test syncPerson on first record
if ($result['ok'] && !empty($result['data'])) {
    $person = $result['data'][0];
    echo "First person ID: " . ($person['id'] ?? 'none') . "\n";
    try {
        $r = syncPerson($pdo, $person);
        echo "syncPerson result: $r\n";
    } catch (\Throwable $e) {
        echo "syncPerson FAIL: " . get_class($e) . ": " . $e->getMessage() . " in " . $e->getFile() . ":" . $e->getLine() . "\n";
    }
}

echo "ALL DONE\n";
