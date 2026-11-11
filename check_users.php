<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$r = $pdo->query('SELECT name, role FROM users');
while ($row = $r->fetch(PDO::FETCH_ASSOC)) {
    echo $row['name'] . ' (' . $row['role'] . ')' . PHP_EOL;
}
