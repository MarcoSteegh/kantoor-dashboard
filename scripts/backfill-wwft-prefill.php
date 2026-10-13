<?php
declare(strict_types=1);

/**
 * scripts/backfill-wwft-prefill.php
 *
 * Eenmalige backfill van Algemene gegevens voor bestaande WWFT-dossiers uit
 * Simplicate-data. Vult uitsluitend lege dossiervelden bij organisaties;
 * bestaande invoer wint altijd, zodat de reviewer eindverantwoordelijk blijft.
 * Elke wijziging krijgt een audit-rij (bron BACKFILL, gebruiker 0 = systeem).
 *
 * Gebruik:
 *   php scripts/backfill-wwft-prefill.php [--dry-run] [--apply] [--live] [--dossier=<id>] [--env=<pad>]
 *
 *   --dry-run   Alleen tonen wat er zou veranderen (default).
 *   --apply     Echt schrijven.
 *   --live      Gaten ook live uit Simplicate aanvullen (default: alleen lokale
 *               sync-data; zonder --live geen enkele API-call).
 *   --dossier   Alleen dit dossier behandelen (handig voor controle vooraf).
 *   --env       Alternatief .env-bestand (zoals migrate.php).
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Alleen via de commandoregel bruikbaar.');
}

$args = $_SERVER['argv'] ?? [];
$options = ['apply' => false, 'live' => false, 'dossier' => 0];
foreach (array_slice($args, 1) as $arg) {
    if ($arg === '--dry-run') continue;
    if ($arg === '--apply') { $options['apply'] = true; continue; }
    if ($arg === '--live') { $options['live'] = true; continue; }
    if (str_starts_with($arg, '--dossier=')) {
        $options['dossier'] = (int)substr($arg, strlen('--dossier='));
        continue;
    }
    if (str_starts_with($arg, '--env=')) {
        $path = substr($arg, strlen('--env='));
        if ($path !== '') putenv('KANTOOR_ENV_FILE=' . $path);
        continue;
    }
    fwrite(STDERR, "Onbekende optie: $arg\n");
    fwrite(STDERR, "Gebruik: php scripts/backfill-wwft-prefill.php [--dry-run] [--apply] [--live] [--dossier=<id>] [--env=<pad>]\n");
    exit(1);
}

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/../api/log.php';
require_once __DIR__ . '/../api/Simplicate.php';
require_once __DIR__ . '/../api/sync-functions.php';
require_once __DIR__ . '/../api/wwft-persistence.php';

try {
    $pdo = db();
} catch (PDOException $e) {
    fwrite(STDERR, 'DB-connectie mislukt: ' . $e->getMessage() . "\n");
    exit(1);
}

$fields = ['statutory_name', 'trade_name', 'entity_address_line', 'entity_postal_code', 'entity_city', 'entity_country'];

$sql = "
    SELECT d.id, d.statutory_name, d.trade_name, d.entity_address_line,
           d.entity_postal_code, d.entity_city, d.entity_country, d.entity_data_source,
           c.name, c.simplicate_id, c.type, c.legal_form, c.street, c.house_number,
           c.addition, c.postcode, c.city, c.country, c.kvk_number
    FROM wwft_dossiers d
    JOIN clients c ON c.id = d.client_id
    WHERE c.type = 'organization'
";
$params = [];
if ($options['dossier'] > 0) {
    $sql .= ' AND d.id = ?';
    $params[] = $options['dossier'];
}
$sql .= ' ORDER BY d.id';
$stmt = $pdo->prepare($sql);
$stmt->execute($params);
$dossiers = $stmt->fetchAll();

echo 'Database: ' . DB_NAME . ' op ' . DB_HOST . ':' . DB_PORT . "\n";
echo 'Modus: ' . ($options['apply'] ? 'SCHRIJVEN' : 'dry-run (alleen tonen)') . ', live-aanvulling: ' . ($options['live'] ? 'aan' : 'uit') . "\n";
echo count($dossiers) . " organisatiedossier(s) gevonden.\n\n";

$simplicate = null;
if ($options['live']) {
    try {
        $simplicate = Simplicate::fromEnv();
    } catch (Throwable $e) {
        fwrite(STDERR, 'Simplicate-configuratie ontbreekt: ' . $e->getMessage() . " (alleen lokale data gebruikt)\n");
    }
}

$filled = 0;
$skipped = 0;
foreach ($dossiers as $dossier) {
    $dossierId = (int)$dossier['id'];
    $empty = [];
    foreach ($fields as $field) {
        if (trim((string)($dossier[$field] ?? '')) === '') $empty[] = $field;
    }
    if ($empty === []) {
        echo "Dossier $dossierId: volledig, overgeslagen.\n";
        $skipped++;
        continue;
    }

    $liveOrg = null;
    $simId = trim((string)($dossier['simplicate_id'] ?? ''));
    if ($options['live'] && $simplicate !== null && $simId !== '') {
        try {
            $res = $simplicate->getOrganizationById($simId);
            if ($res['ok']) $liveOrg = $res['data']['data'] ?? null;
        } catch (Throwable $e) {
            fwrite(STDERR, "Dossier $dossierId: live ophalen mislukt, alleen lokale data gebruikt.\n");
        }
    }

    $candidates = wwftEntityPrefillCandidates($dossier, is_array($liveOrg) ? $liveOrg : null);
    $fill = [];
    foreach ($empty as $field) {
        if ($candidates[$field] !== null) $fill[$field] = $candidates[$field];
    }
    if ($fill === []) {
        echo "Dossier $dossierId: geen kandidaten (ook Simplicate heeft niets), overgeslagen.\n";
        $skipped++;
        continue;
    }

    $source = trim((string)($dossier['entity_data_source'] ?? '')) !== '' ? null : 'Simplicate';
    echo "Dossier $dossierId ({$dossier['name']}): vult " . implode(', ', array_keys($fill))
        . ($source !== null ? ' + herkomst Simplicate' : '') . "\n";

    if (!$options['apply']) continue;

    $pdo->beginTransaction();
    try {
        $set = implode(', ', array_map(static fn($c) => "`$c` = ?", array_keys($fill)));
        $values = array_values($fill);
        if ($source !== null) {
            $set .= ', `entity_data_source` = ?';
            $values[] = $source;
        }
        $values[] = $dossierId;
        $pdo->prepare("UPDATE wwft_dossiers SET $set WHERE id = ?")->execute($values);
        $auditNew = $fill;
        if ($source !== null) $auditNew['entity_data_source'] = $source;
        wwftAudit($pdo, $dossierId, 'backfill', 'wwft_dossier', (string)$dossierId, [
            'old' => null,
            'new' => $auditNew,
        ], 0, ['source' => 'BACKFILL']);
        $pdo->commit();
        $filled++;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        fwrite(STDERR, "Dossier $dossierId: MISLUKT, niets geschreven ({$e->getMessage()}).\n");
    }
}

echo "\nKlaar: $filled dossier(s) bijgevuld, $skipped overgeslagen.\n";
if (!$options['apply']) {
    echo "Dit was een dry-run; herhaal met --apply om echt te schrijven.\n";
}
