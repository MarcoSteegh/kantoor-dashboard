<?php
require __DIR__ . '/api/db.php';
require __DIR__ . '/api/Simplicate.php';

$s = Simplicate::fromEnv();
echo "fromEnv OK\n";

$r = $s->getAllPersons(null, 5, 0);
echo "getAllPersons ok: " . var_export($r['ok'], true) . "\n";
if (!$r['ok']) {
    echo "ERROR: " . ($r['error'] ?? 'unknown') . "\n";
} else {
    echo "Records: " . count($r['data']) . "\n";
    if (!empty($r['data'])) {
        echo "Eerste record: " . json_encode($r['data'][0]['full_name'] ?? 'n/a') . "\n";
    }
}
echo "TEST KLAAR\n";
