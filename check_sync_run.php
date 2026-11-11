<?php
require __DIR__ . '/api/db.php';
require __DIR__ . '/api/auth.php';
require __DIR__ . '/api/Simplicate.php';
require __DIR__ . '/api/log.php';
require __DIR__ . '/api/sync-functions.php';

$pdo = db();
echo "DB OK\n";

try {
    $simplicate = Simplicate::fromEnv();
    echo "Simplicate fromEnv OK\n";
} catch (\Throwable $e) {
    echo "fromEnv error: " . get_class($e) . ": " . $e->getMessage() . "\n";
}

$lastSync = getLastSyncTime($pdo);
echo "LastSync: " . ($lastSync ?? 'null') . "\n";

$syncLogId = startSyncLog($pdo, 'simplicate');
echo "SyncLogId: $syncLogId\n";
echo "ALL OK - no fatal error\n";
