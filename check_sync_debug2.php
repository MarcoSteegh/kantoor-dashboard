<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

echo "Start\n";
require __DIR__ . '/api/db.php';
echo "db.php loaded\n";
$pdo = db();
echo "DB OK\n";

echo "About to require auth.php\n";
require __DIR__ . '/api/auth.php';
echo "auth.php loaded\n";

echo "About to require Simplicate.php\n";
require __DIR__ . '/api/Simplicate.php';
echo "Simplicate.php loaded\n";

echo "About to require log.php\n";
require __DIR__ . '/api/log.php';
echo "log.php loaded\n";

echo "About to require sync-functions.php\n";
require __DIR__ . '/api/sync-functions.php';
echo "sync-functions.php loaded\n";

echo "ALL OK\n";
