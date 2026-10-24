<?php
declare(strict_types=1);
require __DIR__ . '/api/db.php';

echo "=== DB DIAGNOSE ===\n";
try {
    $pdo = db();
    echo "DB-verbinding: OK\n";

    $r = $pdo->query("SELECT version FROM migrations ORDER BY version DESC LIMIT 1");
    $row = $r->fetch(PDO::FETCH_ASSOC);
    echo "DB_VERSION=" . ($row['version'] ?? 'ONBEKEND') . "\n";

    $users = $pdo->query("SHOW TABLES LIKE 'users'")->fetch();
    echo "Users-tabel: " . ($users ? 'BESTAAT' : 'ONTBREKT') . "\n";

    $sess = $pdo->query("SHOW TABLES LIKE 'active_sessions'")->fetch();
    echo "Active_sessions: " . ($sess ? 'BESTAAT' : 'ONTBREKT') . "\n";

    $envFile = (getenv('KANTOOR_ENV_FILE') ?: __DIR__ . '/../.env');
    echo ".env pad: $envFile " . (file_exists($envFile) ? 'BESTAAT' : 'ONTBREKT') . "\n";

    $dbPass = getenv('DB_PASS') ?: '';
    echo "DB_PASS geladen: " . ($dbPass ? 'JA (lengte '.strlen($dbPass).')' : 'NOG NIET') . "\n";

    echo "\nLogin-404/400 oorzaak waarschijnlijk: sessie/auth of ontbrekende tabel, NIET DB-verbinding.\n";
} catch (Throwable $e) {
    echo "DB-FOUT: " . $e->getMessage() . "\n";
    echo "Bestand: " . $e->getFile() . ":" . $e->getLine() . "\n";
}
