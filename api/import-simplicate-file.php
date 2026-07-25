<?php
declare(strict_types=1);
/**
 * Import Simplicate data from a JSON export file.
 *
 * Gebruik:
 *   php api/import-simplicate-file.php --file=simplicate-export.json
 *
 * Het JSON-bestand moet het formaat hebben zoals gegenereerd door simplicate-sync-remote.php:
 * { "exported_at": "...", "records": [ { "simplicate_id": "...", "name": "...", ... }, ... ] }
 */

$opts = getopt(['file:'], ['help']);

if (isset($opts['help']) || empty($opts['file'])) {
    echo "Simplicate JSON Import\n";
    echo "======================\n\n";
    echo "Gebruik:\n";
    echo "  php api/import-simplicate-file.php --file=simplicate-export.json\n\n";
    echo "Opties:\n";
    echo "  --file   Pad naar het JSON-exportbestand\n";
    echo "  --help   Toon deze help\n";
    exit(0);
}

$filePath = $opts['file'];
if (!file_exists($filePath)) {
    echo "Fout: bestand '$filePath' niet gevonden.\n";
    exit(1);
}

$json = file_get_contents($filePath);
if ($json === false) {
    echo "Fout: kan bestand niet lezen.\n";
    exit(1);
}

$export = json_decode($json, true);
if (!$export || empty($export['records'])) {
    echo "Fout: ongeldig JSON-formaat. Verwacht een object met 'records' array.\n";
    exit(1);
}

$records = $export['records'];
echo "JSON-bestand geladen: " . count($records) . " records\n";
echo "Geëxporteerd op: " . ($export['exported_at'] ?? '?') . "\n";
echo "Simplicate domein: " . ($export['domain'] ?? '?') . "\n\n";

// Simulate the import-simplicate.php API call
$_SERVER['REQUEST_METHOD'] = 'POST';
$_SERVER['HTTP_HOST'] = 'localhost';

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

// Simulate a logged-in user (for CLI import, use first beheerder)
$pdo = db();
$stmt = $pdo->query("SELECT id, name, role FROM users WHERE role = 'beheerder' ORDER BY name LIMIT 1");
$adminUser = $stmt->fetch();

if (!$adminUser) {
    echo "Fout: geen beheerder gevonden in de database.\n";
    exit(1);
}

$_SESSION['user_id'] = (int)$adminUser['id'];
$_SESSION['role'] = $adminUser['role'];
$_SESSION['user_name'] = $adminUser['name'];
$_SESSION['last_activity'] = time();

echo "Gebruiker: {$adminUser['name']} ({$adminUser['role']})\n\n";

// Import logic (from import-simplicate.php)
$created = 0;
$updated = 0;

foreach ($records as $record) {
    $simplicateId = trim($record['simplicate_id'] ?? '');
    $name = trim($record['name'] ?? '');
    if ($simplicateId === '' || $name === '') continue;

    $existing = null;
    $stmt = $pdo->prepare("SELECT id FROM clients WHERE simplicate_id = ?");
    $stmt->execute([$simplicateId]);
    $existing = $stmt->fetch();

    $isActive = (int)($record['is_active'] ?? 1);

    if ($existing) {
        $stmt = $pdo->prepare("UPDATE clients SET name = ?, first_name = ?, last_name_prefix = ?, last_name = ?, street = ?, house_number = ?, addition = ?, postcode = ?, city = ?, is_active = ?, synced_at = NOW() WHERE simplicate_id = ?");
        $stmt->execute([
            $name,
            $record['first_name'] ?? '',
            $record['last_name_prefix'] ?? '',
            $record['last_name'] ?? '',
            $record['street'] ?? '',
            $record['house_number'] ?? '',
            $record['addition'] ?? '',
            $record['postcode'] ?? '',
            $record['city'] ?? '',
            $isActive,
            $simplicateId,
        ]);
        $updated++;
    } else {
        $stmt = $pdo->prepare("INSERT INTO clients (simplicate_id, name, first_name, last_name_prefix, last_name, street, house_number, addition, postcode, city, is_active, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([
            $simplicateId,
            $name,
            $record['first_name'] ?? '',
            $record['last_name_prefix'] ?? '',
            $record['last_name'] ?? '',
            $record['street'] ?? '',
            $record['house_number'] ?? '',
            $record['addition'] ?? '',
            $record['postcode'] ?? '',
            $record['city'] ?? '',
            $isActive,
        ]);
        $created++;
    }

    // Import contact
    $email = trim($record['email'] ?? '');
    $phone = trim($record['phone'] ?? '');
    if ($email !== '' || $phone !== '') {
        $clientId = $existing ? (int)$existing['id'] : (int)$pdo->lastInsertId();
        $stmt = $pdo->prepare("SELECT id FROM client_contacts WHERE client_id = ? AND name = ?");
        $stmt->execute([$clientId, $name]);
        $contact = $stmt->fetch();
        if ($contact) {
            $stmt = $pdo->prepare("UPDATE client_contacts SET email = ?, phone = ? WHERE id = ?");
            $stmt->execute([$email, $phone ?: null, $contact['id']]);
        } else {
            $stmt = $pdo->prepare("INSERT INTO client_contacts (client_id, name, email, phone, role) VALUES (?, ?, ?, ?, 'Relatie')");
            $stmt->execute([$clientId, $name, $email, $phone ?: null]);
        }
    }
}

$stmt = $pdo->query("SELECT COUNT(*) FROM clients WHERE simplicate_id IS NOT NULL AND is_active = 0");
$deactivated = (int)$stmt->fetchColumn();

logAudit($pdo, 'import', 'simplicate', null, "Simplicate file import: $created aangemaakt, $updated bijgewerkt");

echo "\n=== Import voltooid! ===\n";
echo "  Nieuw aangemaakt: $created\n";
echo "  Bijgewerkt: $updated\n";
echo "  Inactief (in Simplicate): $deactivated\n";
