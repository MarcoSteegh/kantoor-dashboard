<?php
echo "Start\n";
require __DIR__ . '/api/db.php';
echo "db OK\n";
require __DIR__ . '/api/auth.php';
echo "auth OK\n";
require __DIR__ . '/api/Simplicate.php';
echo "Simplicate OK\n";
require __DIR__ . '/api/log.php';
echo "log OK\n";
try {
    require __DIR__ . '/api/sync-functions.php';
    echo "sync-functions OK\n";
} catch (\Throwable $e) {
    echo "FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
    echo "File: " . $e->getFile() . ":" . $e->getLine() . "\n";
}
echo "End\n";
