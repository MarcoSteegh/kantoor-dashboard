<?php
echo "Start\n";
require __DIR__ . '/api/db.php';
echo "db OK\n";
require __DIR__ . '/api/Simplicate.php';
echo "Simplicate OK\n";
$s = Simplicate::fromEnv();
echo "fromEnv OK: " . get_class($s) . "\n";
echo "ALL DONE\n";
