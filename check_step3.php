<?php
echo "Step 1\n";
require __DIR__ . '/api/db.php';
echo "Step 2\n";
$pdo = db();
echo "Step 3\n";
require __DIR__ . '/api/auth.php';
echo "Step 4\n";
require __DIR__ . '/api/Simplicate.php';
echo "Step 5\n";
require __DIR__ . '/api/log.php';
echo "Step 6\n";
require __DIR__ . '/api/sync-functions.php';
echo "Step 7\n";
echo "ALL DONE\n";
