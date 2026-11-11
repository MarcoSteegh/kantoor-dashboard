<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$r = $pdo->query('SELECT name, totp_enabled, totp_secret FROM users WHERE name = "Marco"');
$row = $r->fetch(PDO::FETCH_ASSOC);
echo "name=" . $row['name'] . " totp_enabled=" . $row['totp_enabled'] . " totp_secret=" . ($row['totp_secret'] ?? 'NULL') . PHP_EOL;
