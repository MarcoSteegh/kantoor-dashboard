<?php
require __DIR__ . '/api/db.php';
require __DIR__ . '/api/auth.php';
require __DIR__ . '/api/Simplicate.php';
require __DIR__ . '/api/log.php';
require __DIR__ . '/api/sync-functions.php';

$s = Simplicate::fromEnv();
echo "fromEnv OK\n";

$result = $s->getAllPersons(null, 5, 0);
echo "getAllPersons ok: " . var_export($result['ok'], true) . "\n";
if (!$result['ok']) {
    echo "error: " . ($result['error'] ?? 'unknown') . "\n";
} else {
    echo "records: " . count($result['data']) . "\n";
}
echo "ALL OK\n";
