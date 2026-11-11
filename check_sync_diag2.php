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

// Check sync_log columns
echo "=== sync_log schema ===\n";
$stmt = $pdo->query("SHOW COLUMNS FROM sync_log");
while ($col = $stmt->fetch(PDO::FETCH_ASSOC)) {
    echo "  " . $col['Field'] . " (" . $col['Type'] . ")\n";
}

// Test getLastSyncTime
echo "=== getLastSyncTime ===\n";
try {
    $t = getLastSyncTime($pdo);
    echo "OK: " . ($t ?? 'null') . "\n";
} catch (\Throwable $e) {
    echo "FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
}

// Test startSyncLog
echo "=== startSyncLog ===\n";
try {
    $id = startSyncLog($pdo, 'simplicate');
    echo "OK: id=$id\n";
} catch (\Throwable $e) {
    echo "FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
}

// Test fromEnv
echo "=== fromEnv ===\n";
try {
    $simplicate = Simplicate::fromEnv();
    echo "OK: " . get_class($simplicate) . "\n";
} catch (\Throwable $e) {
    echo "FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
}

echo "=== ALL CHECKS DONE ===\n";
