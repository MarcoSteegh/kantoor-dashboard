<?php
echo "Start\n";
require __DIR__ . '/api/db.php';
echo "db OK\n";
$pdo = db();

require __DIR__ . '/api/auth.php';
echo "auth OK\n";

require __DIR__ . '/api/Simplicate.php';
echo "Simplicate OK\n";

$simplicate = Simplicate::fromEnv();
echo "fromEnv OK\n";

$result = $simplicate->getAllPersons(null, 5, 0);
echo "getAllPersons ok: " . var_export($result['ok'], true) . "\n";
if (!$result['ok']) {
    echo "error: " . ($result['error'] ?? 'unknown') . "\n";
    exit(1);
}
echo "Records: " . count($result['data']) . "\n";

// Check Ryswyck BV
$stmt = $pdo->prepare("SELECT name, updated_at, simplicate_id FROM clients WHERE name LIKE '%Ryswyck%'");
$stmt->execute();
$rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
if (empty($rows)) {
    echo "Ryswyck BV NIET gevonden in lokale DB\n";
} else {
    foreach ($rows as $row) {
        echo "Naam: " . $row['name'] . "\n";
        echo "Updated_at: " . $row['updated_at'] . "\n";
        echo "Simplicate ID: " . $row['simplicate_id'] . "\n";
    }
}

echo "ALL OK\n";
