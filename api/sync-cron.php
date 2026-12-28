<?php
declare(strict_types=1);

/**
 * Simplicate automatische sync (CLI-versie).
 *
 * Gebruik:
 *   php api/sync-cron.php           —incrementele sync (sinds laatste succesvolle sync)
 *   php api/sync-cron.php --full    —volledige sync (alles)
 *
 * Plan in via Windows Task Scheduler:
 *   Programma: C:\xampp\php\php.exe
 *   Argument:  C:\xampp\htdocs\kantoor-dashboard\api\sync-cron.php
 *   Trigger:   Dagelijks om 19:00
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Dit script kan alleen via de command line worden uitgevoerd.');
}

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/Simplicate.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/sync-functions.php';

$fullMode = in_array('--full', $argv ?? []);

echo "=== Simplicate Cron Sync ===\n";
echo "Modus: " . ($fullMode ? 'Volledig' : 'Incrementeel') . "\n";
echo "Tijd: " . date('Y-m-d H:i:s') . "\n\n";

$pdo = db();

// Bepaal laatste sync-tijdstip
$lastSync = null;
if (!$fullMode) {
    $stmt = $pdo->prepare('SELECT started_at FROM sync_log WHERE status = ? ORDER BY started_at DESC LIMIT 1');
    $stmt->execute(['completed']);
    $row = $stmt->fetch();
    $lastSync = $row ? $row['started_at'] : null;
    echo $lastSync ? "Laatste sync: $lastSync\n" : "Geen eerdere sync gevonden — volledige sync gestart.\n\n";
}

try {
    $simplicate = Simplicate::fromEnv();
} catch (\RuntimeException $e) {
    echo "FOUT: " . $e->getMessage() . "\n";
    exit(1);
}

// Start sync log
$stmt = $pdo->prepare('INSERT INTO sync_log (sync_type, status) VALUES (?, ?)');
$stmt->execute(['simplicate_cron', 'running']);
$syncLogId = (int)$pdo->lastInsertId();

$recordsFetched = 0;
$recordsCreated = 0;
$recordsUpdated = 0;
$recordsDeactivated = 0;

try {
    // Sync personen
    echo "Personen ophalen...\n";
    $personsResult = $simplicate->getAllPersons($lastSync);
    if (!$personsResult['ok']) {
        throw new \RuntimeException($personsResult['error'] ?? 'Onbekende fout bij ophalen personen');
    }

    foreach ($personsResult['data'] as $person) {
        $result = syncPerson($pdo, $person);
        $recordsFetched++;
        match ($result) {
            'created' => $recordsCreated++,
            'updated' => $recordsUpdated++,
            'deactivated' => $recordsDeactivated++,
            default => null,
        };
    }
    echo "  " . count($personsResult['data']) . " personen verwerkt.\n";

    // Sync organisaties
    echo "Ondernemingen ophalen...\n";
    $orgsResult = $simplicate->getAllOrganizations($lastSync);
    if (!$orgsResult['ok']) {
        throw new \RuntimeException($orgsResult['error'] ?? 'Onbekende fout bij ophalen organisaties');
    }

    foreach ($orgsResult['data'] as $org) {
        $result = syncOrganization($pdo, $org);
        $recordsFetched++;
        match ($result) {
            'created' => $recordsCreated++,
            'updated' => $recordsUpdated++,
            'deactivated' => $recordsDeactivated++,
            default => null,
        };
    }
    echo "  " . count($orgsResult['data']) . " organisaties verwerkt.\n";

    // Controleer of gedeactiveerde klanten nog openstaande taken hebben.
    $inactiveWithOpenTasks = inactiveClientsWithOpenTasks($pdo);

    // Rond sync log af
    $stmt = $pdo->prepare('UPDATE sync_log SET status = ?, finished_at = NOW(), records_fetched = ?, records_created = ?, records_updated = ?, records_deactivated = ?, error_message = ? WHERE id = ?');
    $stmt->execute(['completed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated, null, $syncLogId]);

    echo "\n=== Sync voltooid ===\n";
    echo "Opgehaald:     $recordsFetched\n";
    echo "Aangemaakt:    $recordsCreated\n";
    echo "Bijgewerkt:    $recordsUpdated\n";
    echo "Gedeactiveerd: $recordsDeactivated\n";
    if ($inactiveWithOpenTasks !== []) {
        $openTaskCount = array_sum(array_map(static fn(array $c): int => count($c['open_tasks']), $inactiveWithOpenTasks));
        echo "\nLET OP: " . count($inactiveWithOpenTasks) . " gedeactiveerde klant(en) met $openTaskCount openstaande taak/taken:\n";
        foreach ($inactiveWithOpenTasks as $client) {
            $titles = array_map(static fn(array $t): string => $t['title'] . ' [' . $t['status'] . ']', $client['open_tasks']);
            echo "  - {$client['name']}: " . implode(', ', $titles) . "\n";
        }
    }

} catch (\Exception $e) {
    $errorMsg = $e->getMessage();
    $stmt = $pdo->prepare('UPDATE sync_log SET status = ?, finished_at = NOW(), records_fetched = ?, records_created = ?, records_updated = ?, records_deactivated = ?, error_message = ? WHERE id = ?');
    $stmt->execute(['failed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated, $errorMsg, $syncLogId]);

    echo "\nFOUT: $errorMsg\n";
    exit(1);
}
