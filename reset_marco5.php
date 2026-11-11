<?php
require __DIR__ . '/api/db.php';
$pdo = db();
$pdo->prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE name = ?')->execute(['Marco']);
echo "Marco MFA volledig uitgeschakeld (secret + enabled)" . PHP_EOL;
