<?php
error_reporting(E_ALL);
echo "Start\n";
try {
    include __DIR__ . '/check_full_sync_final.php';
    echo "Included OK\n";
} catch (\Throwable $e) {
    echo "FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
    echo "File: " . $e->getFile() . ":" . $e->getLine() . "\n";
}
echo "End\n";
