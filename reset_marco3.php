<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$pdo->prepare('UPDATE users SET password_hash = ? WHERE name = ?')->execute(['$2y$12$mDYJTOM.RTL.Q2kyF.dtPuzmtnjBq2JfxyOck9bcZ.jmuy1jFd4uW', 'Marco']);
echo "Marco wachtwoord = Temp123! (lokale dev, geen impact)" . PHP_EOL;
