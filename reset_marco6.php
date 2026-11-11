<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$pdo->prepare('UPDATE users SET role = ?, totp_enabled = 0, totp_secret = NULL WHERE name = ?')->execute(['medewerker', 'Marco']);
echo "Marco tijdelijk medewerker (geen MFA). Wachtwoord = Temp123!" . PHP_EOL;
