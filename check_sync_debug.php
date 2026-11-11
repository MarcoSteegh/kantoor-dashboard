<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

echo "Start\n";

try {
    require __DIR__ . '/api/db.php';
    echo "db.php loaded\n";
    $pdo = db();
    echo "DB OK\n";
} catch (\Throwable $e) {
    echo "DB error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

try {
    require __DIR__ . '/api/auth.php';
    echo "auth.php loaded\n";
} catch (\Throwable $e) {
    echo "auth.php error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

try {
    require __DIR__ . '/api/Simplicate.php';
    echo "Simplicate.php loaded\n";
} catch (\Throwable $e) {
    echo "Simplicate.php error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

try {
    require __DIR__ . '/api/log.php';
    echo "log.php loaded\n";
} catch (\Throwable $e) {
    echo "log.php error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

try {
    require __DIR__ . '/api/sync-functions.php';
    echo "sync-functions.php loaded\n";
} catch (\Throwable $e) {
    echo "sync-functions.php error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

echo "All files loaded OK\n";
