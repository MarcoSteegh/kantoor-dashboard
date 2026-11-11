<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

require __DIR__ . '/api/db.php';
require __DIR__ . '/api/Simplicate.php';

$env = [
    'SIMPLICATE_DOMAIN' => getenv('SIMPLICATE_DOMAIN'),
    'SIMPLICATE_API_KEY' => getenv('SIMPLICATE_API_KEY'),
    'SIMPLICATE_API_SECRET' => getenv('SIMPLICATE_API_SECRET'),
];
echo "Env: " . json_encode($env) . "\n";

try {
    $simplicate = Simplicate::fromEnv();
    echo "fromEnv OK\n";
} catch (\Throwable $e) {
    echo "fromEnv FAIL: " . get_class($e) . ": " . $e->getMessage() . "\n";
    exit(1);
}

$result = $simplicate->getAllPersons(null, 5, 0);
echo "getAllPersons ok: " . var_export($result['ok'], true) . "\n";
if (!$result['ok']) {
    echo "getAllPersons error: " . ($result['error'] ?? 'unknown') . "\n";
} else {
    echo "Records: " . count($result['data']) . "\n";
}
echo "ALL OK\n";
