<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$pdo->prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE name = ?')->execute(['Marco']);
echo "Marco MFA uitgeschakeld (lokale dev). Wachtwoord = Temp123!" . PHP_EOL;
