<?php
// scripts/e2e-cleanup.php - ruimt E2E-testdata op in de test-database.
// Wordt aangeroepen door e2e-global-setup.cjs vóór de testsuite.
declare(strict_types=1);

$envFile = getenv('KANTOOR_ENV_FILE') ?: __DIR__ . '/../.env.test';
$lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
foreach ($lines as $line) {
    $line = trim($line);
    if ($line === '' || str_starts_with($line, '#')) continue;
    $parts = explode('=', $line, 2);
    if (count($parts) !== 2) continue;
    putenv(trim($parts[0]) . '=' . trim($parts[1]));
}

$pdo = new PDO(
    sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', getenv('DB_HOST'), getenv('DB_PORT'), getenv('DB_NAME')),
    getenv('DB_USER'),
    getenv('DB_PASS'),
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

// Verwijder E2E-taken
$pdo->exec("DELETE FROM tasks WHERE title LIKE 'E2E-%'");

// Verwijder E2E-credentials
$pdo->exec("DELETE FROM credentials WHERE site_name LIKE 'E2E-%'");

// Verwijder E2E-testklanten (en hun planning items)
$pdo->exec("DELETE FROM planning_items WHERE client_id IN (SELECT id FROM clients WHERE name LIKE 'E2E-%')");
$pdo->exec("DELETE FROM clients WHERE name LIKE 'E2E-%'");

// Verwijder E2E-templates
$pdo->exec("DELETE FROM templates WHERE name LIKE 'E2E-%'");

echo "E2E cleanup done.\n";