<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

require __DIR__ . '/api/db.php';
require __DIR__ . '/api/auth.php';
require __DIR__ . '/api/Simplicate.php';
require __DIR__ . '/api/log.php';
require __DIR__ . '/api/sync-functions.php';

$pdo = db();
echo "DB OK\n";

$simplicate = Simplicate::fromEnv();
echo "fromEnv OK\n";

$result = $simplicate->getAllPersons(null, 5, 0);
echo "getAllPersons ok: " . var_export($result['ok'], true) . "\n";
if (!$result['ok']) {
    echo "getAllPersons error: " . ($result['error'] ?? 'unknown') . "\n";
} else {
    echo "Records fetched: " . count($result['data']) . "\n";
}
echo "ALL OK\n";
