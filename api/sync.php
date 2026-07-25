<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/Simplicate.php';
require_once __DIR__ . '/log.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'POST') {
        requireAuth();
        $user = requireAuth();

        return runSync($pdo, $user);
    }

    if ($method === 'GET') {
        requireAuth();

        $limit = min((int)($query['limit'] ?? 10), 50);
        $offset = max((int)($query['offset'] ?? 0), 0);

        $stmt = $pdo->prepare('SELECT * FROM sync_log ORDER BY started_at DESC LIMIT ? OFFSET ?');
        $stmt->execute([$limit, $offset]);
        $logs = $stmt->fetchAll();

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM sync_log');
        $countStmt->execute();
        $total = (int)$countStmt->fetchColumn();

        return paginated($logs, $total, $offset > 0 ? intdiv($offset, $limit) + 1 : 1, $limit);
    }

    return error('Methode niet toegestaan.');
});

/**
 * Voer de synchronisatie uit vanuit Simplicate naar de lokale database.
 */
function runSync(PDO $pdo, array $user): array {
    // Een sync kan meerdere pagina's van maximaal 100 records ophalen.
    // Geef de PHP-request daarom dezelfde ruimte als de frontend.
    @set_time_limit(300);

    try {
        $simplicate = Simplicate::fromEnv();
    } catch (\RuntimeException $e) {
        return error($e->getMessage());
    }

    // Bepaal laatste sync-tijdstip voor incrementele sync
    $lastSync = getLastSyncTime($pdo);

    // Start sync log
    $syncLogId = startSyncLog($pdo, 'simplicate');

    $recordsFetched = 0;
    $recordsCreated = 0;
    $recordsUpdated = 0;
    $recordsDeactivated = 0;

    try {
        // Sync personen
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

        // Sync organisaties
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

        // Rond sync log af
        finishSyncLog($pdo, $syncLogId, 'completed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated);

        logAudit($pdo, 'simplicate_sync', 'sync_log', $syncLogId,
            "Sync voltooid: $recordsFetched opgehaald, $recordsCreated aangemaakt, $recordsUpdated bijgewerkt, $recordsDeactivated gedeactiveerd");

        return ok([
            'sync_log_id' => $syncLogId,
            'records_fetched' => $recordsFetched,
            'records_created' => $recordsCreated,
            'records_updated' => $recordsUpdated,
            'records_deactivated' => $recordsDeactivated,
        ]);

    } catch (\Exception $e) {
        finishSyncLog($pdo, $syncLogId, 'failed', $recordsFetched, $recordsCreated, $recordsUpdated, $recordsDeactivated, $e->getMessage());
        logAudit($pdo, 'simplicate_sync_failed', 'sync_log', $syncLogId, $e->getMessage());
        return error('Synchronisatie mislukt: ' . $e->getMessage());
    }
}

/**
 * Haal het laatste succesvolle sync-tijdstip op.
 */
function getLastSyncTime(PDO $pdo): ?string {
    $stmt = $pdo->prepare('SELECT started_at FROM sync_log WHERE status = ? ORDER BY started_at DESC LIMIT 1');
    $stmt->execute(['completed']);
    $row = $stmt->fetch();
    return $row ? $row['started_at'] : null;
}

/**
 * Start een nieuw sync log.
 */
function startSyncLog(PDO $pdo, string $syncType): int {
    $stmt = $pdo->prepare('INSERT INTO sync_log (sync_type, status) VALUES (?, ?)');
    $stmt->execute([$syncType, 'running']);
    return (int)$pdo->lastInsertId();
}

/**
 * Rond het sync log af.
 */
function finishSyncLog(PDO $pdo, int $id, string $status, int $fetched, int $created, int $updated, int $deactivated, ?string $error = null): void {
    $stmt = $pdo->prepare('UPDATE sync_log SET status = ?, finished_at = NOW(), records_fetched = ?, records_created = ?, records_updated = ?, records_deactivated = ?, error_message = ? WHERE id = ?');
    $stmt->execute([$status, $fetched, $created, $updated, $deactivated, $error, $id]);
}

/**
 * Synchroniseer een persoon vanuit Simplicate.
 * Retourneert 'created', 'updated', 'deactivated' of 'unchanged'.
 */
function syncPerson(PDO $pdo, array $person): string {
    $simplicateId = $person['id'] ?? '';
    if ($simplicateId === '') return 'unchanged';

    $isActive = ($person['is_active'] ?? true) ? 1 : 0;
    $firstName = $person['first_name'] ?? '';
    $prefix = $person['family_name_prefix'] ?? '';
    $lastName = $person['family_name'] ?? '';
    $fullName = $person['full_name'] ?? trim("$firstName $prefix $lastName");
    $email = $person['email'] ?? null;
    $phone = $person['phone'] ?? null;
    $birthdate = $person['date_of_birth'] ?? null;
    $relationNumber = $person['relation_number'] ?? null;

    [$street, $houseNumber, $addition, $postcode, $city] = mapSimplicateAddress($person['address'] ?? null);

    // Controleer of record al bestaat
    $stmt = $pdo->prepare('SELECT id, is_active FROM clients WHERE simplicate_id = ?');
    $stmt->execute([$simplicateId]);
    $existing = $stmt->fetch();

    if ($existing) {
        // Update bestaand record
        $stmt = $pdo->prepare('UPDATE clients SET name = ?, first_name = ?, last_name_prefix = ?, last_name = ?, email = ?, phone = ?, birthdate = ?, street = ?, house_number = ?, addition = ?, postcode = ?, city = ?, client_number = ?, is_active = ?, type = ?, synced_at = NOW() WHERE id = ?');
        $stmt->execute([$fullName, $firstName, $prefix, $lastName, $email, $phone, $birthdate, $street, $houseNumber, $addition, $postcode, $city, $relationNumber, $isActive, 'person', $existing['id']]);

        // Was actief, nu inactief
        if ($existing['is_active'] && !$isActive) {
            return 'deactivated';
        }
        return 'updated';
    }

    // Nieuw record aanmaken
    $stmt = $pdo->prepare('INSERT INTO clients (name, first_name, last_name_prefix, last_name, email, phone, birthdate, street, house_number, addition, postcode, city, client_number, simplicate_id, type, is_active, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())');
    $stmt->execute([$fullName, $firstName, $prefix, $lastName, $email, $phone, $birthdate, $street, $houseNumber, $addition, $postcode, $city, $relationNumber, $simplicateId, 'person', $isActive]);

    return 'created';
}

/**
 * Synchroniseer een organisatie vanuit Simplicate.
 * Retourneert 'created', 'updated', 'deactivated' of 'unchanged'.
 */
function syncOrganization(PDO $pdo, array $org): string {
    $simplicateId = $org['id'] ?? '';
    if ($simplicateId === '') return 'unchanged';

    $isActive = ($org['is_active'] ?? true) ? 1 : 0;
    $name = $org['name'] ?? '';
    $email = $org['email'] ?? null;
    $phone = $org['phone'] ?? null;
    $relationNumber = $org['relation_number'] ?? null;

    // Simplicate gebruikt visiting_address voor organisaties.
    [$street, $houseNumber, $addition, $postcode, $city] = mapSimplicateAddress($org['visiting_address'] ?? null);

    // Controleer of record al bestaat
    $stmt = $pdo->prepare('SELECT id, is_active FROM clients WHERE simplicate_id = ?');
    $stmt->execute([$simplicateId]);
    $existing = $stmt->fetch();

    if ($existing) {
        $stmt = $pdo->prepare('UPDATE clients SET name = ?, email = ?, phone = ?, street = ?, house_number = ?, addition = ?, postcode = ?, city = ?, client_number = ?, is_active = ?, type = ?, synced_at = NOW() WHERE id = ?');
        $stmt->execute([$name, $email, $phone, $street, $houseNumber, $addition, $postcode, $city, $relationNumber, $isActive, 'organization', $existing['id']]);

        if ($existing['is_active'] && !$isActive) {
            return 'deactivated';
        }
        return 'updated';
    }

    $stmt = $pdo->prepare('INSERT INTO clients (name, email, phone, street, house_number, addition, postcode, city, client_number, simplicate_id, type, is_active, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())');
    $stmt->execute([$name, $email, $phone, $street, $houseNumber, $addition, $postcode, $city, $relationNumber, $simplicateId, 'organization', $isActive]);

    return 'created';
}

/** @return array{0: ?string, 1: ?string, 2: ?string, 3: ?string, 4: ?string} */
function mapSimplicateAddress(mixed $address): array {
    if (!is_array($address)) {
        return [null, null, null, null, null];
    }

    // Sommige oude responses bevatten een lijst; de actuele API retourneert een object.
    if (isset($address[0]) && is_array($address[0])) {
        $address = $address[0];
    }

    $street = $address['street'] ?? $address['line_1'] ?? null;
    $houseNumber = $address['number'] ?? null;
    $addition = $address['addition'] ?? $address['line_2'] ?? null;
    $postcode = $address['zip'] ?? $address['postal_code'] ?? null;
    $city = $address['city'] ?? $address['locality'] ?? null;

    // In de actuele API staat huisnummer vaak samen met de straat in line_1.
    if ($houseNumber === null && is_string($street)
        && preg_match('/^(.+?)\s+(\d+[[:alnum:]\/-]*)(?:\s+(.*))?$/u', $street, $matches)) {
        $street = $matches[1];
        $houseNumber = $matches[2];
        $addition = $addition ?? ($matches[3] ?? null);
    }

    return [$street, $houseNumber, $addition, $postcode, $city];
}
