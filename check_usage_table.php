<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$r = $pdo->query("SHOW TABLES LIKE 'usage_log'");
echo ($r->fetch() ? 'usage_log BESTAAT' : 'usage_log MISSING') . PHP_EOL;
