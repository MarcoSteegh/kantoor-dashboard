<?php
echo "Start\n";
try {
    require __DIR__ . '/api/sync-functions.php';
    echo "Loaded OK\n";
} catch (\Throwable $e) {
    echo "Error: " . get_class($e) . ": " . $e->getMessage() . "\n";
    echo "File: " . $e->getFile() . ":" . $e->getLine() . "\n";
} catch (\Error $e) {
    echo "Fatal: " . get_class($e) . ": " . $e->getMessage() . "\n";
    echo "File: " . $e->getFile() . ":" . $e->getLine() . "\n";
}
echo "End\n";
