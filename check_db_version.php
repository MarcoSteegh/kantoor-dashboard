<?php
require __DIR__ . '/api/db.php';
try {
    $pdo = db();
    $r = $pdo->query("SELECT version FROM migrations ORDER BY version DESC LIMIT 1");
    $row = $r->fetch(PDO::FETCH_ASSOC);
    echo "DB_VERSION=" . ($row['version'] ?? 'ONBEKEND') . "\n";
    echo "Status: " . ($row['version'] === 71 ? 'OK (71)' : 'NOG NIET 71 — update nodig') . "\n";
} catch (Throwable $e) {
    echo "FOUT: " . $e->getMessage() . "\n";
}
