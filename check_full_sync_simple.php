<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

echo "Start\n";
require __DIR__ . '/api/db.php';
echo "db OK\n";
$pdo = db();

require __DIR__ . '/api/Simplicate.php';
echo "Simplicate OK\n";

$s = Simplicate::fromEnv();
echo "fromEnv OK\n";

$result = $s->getAllPersons(null, 5, 0);
echo "getAllPersons ok: " . var_export($result['ok'], true) . "\n";
if (!$result['ok']) {
    echo "error: " . ($result['error'] ?? 'unknown') . "\n";
    exit(1);
}
echo "Records: " . count($result['data']) . "\n";

// Test syncPerson on first record
$first = $result['data'][0];
echo "First person: " . ($first['full_name'] ?? 'unknown') . " (id: " . ($first['id'] ?? 'none') . ")\n";

require __DIR__ . '/api/sync-functions.php';
echo "sync-functions OK\n";

$r = syncPerson($pdo, $first);
echo "syncPerson result: $r\n";

echo "ALL DONE\n";
