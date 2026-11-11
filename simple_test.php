<?php
echo "Start\n";
require __DIR__ . '/api/db.php';
echo "db.php loaded\n";
$pdo = db();
echo "DB OK\n";
