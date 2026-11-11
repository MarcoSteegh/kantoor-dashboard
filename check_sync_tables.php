<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$r = $pdo->query("SHOW TABLES LIKE 'sync_log'");
echo ($r->fetch() ? 'sync_log BESTAAT' : 'sync_log ONTBREKT') . "\n";
$r = $pdo->query("SHOW TABLES LIKE 'clients'");
echo ($r->fetch() ? 'clients BESTAAT' : 'clients ONTBREKT') . "\n";
