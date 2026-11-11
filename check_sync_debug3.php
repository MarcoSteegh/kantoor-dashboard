<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

set_error_handler(function($severity, $message, $file, $line) {
    echo "ERROR: [$severity] $message in $file:$line\n";
    return false;
});

register_shutdown_function(function() {
    $error = error_get_last();
    if ($error) {
        echo "SHUTDOWN ERROR: " . json_encode($error) . "\n";
    }
});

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

echo "About to require auth.php\n";
try {
    require __DIR__ . '/api/auth.php';
    echo "auth.php loaded\n";
} catch (\Throwable $e) {
    echo "auth.php error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

echo "About to require Simplicate.php\n";
try {
    require __DIR__ . '/api/Simplicate.php';
    echo "Simplicate.php loaded\n";
} catch (\Throwable $e) {
    echo "Simplicate.php error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

echo "About to require log.php\n";
try {
    require __DIR__ . '/api/log.php';
    echo "log.php loaded\n";
} catch (\Throwable $e) {
    echo "log.php error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

echo "ALL OK\n";
