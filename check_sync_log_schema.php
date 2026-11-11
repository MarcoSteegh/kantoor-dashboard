<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$r = $pdo->query('DESCRIBE sync_log');
while ($row = $r->fetch(PDO::FETCH_ASSOC)) {
    echo $row['Field'] . ' (' . $row['Type'] . ')' . PHP_EOL;
}
