<?php
declare(strict_types=1);

require_once __DIR__ . '/legal-form.php';

/**
 * Gedeelde sync-functies voor zowel de API als de cron-job.
 */

/**
 * Haal het laatste succesvolle sync-tijdstip op.
 */
function getLastSyncTime(PDO $pdo): ?string {
    $stmt = $pdo->prepare('SELECT started_at FROM sync_log WHERE status = ? ORDER BY started_at DESC LIMIT 1');
    $stmt->execute(['completed']);
    $row = $stmt->fetch();
    if (!$row) return null;
    // Buffer van 7 dagen: voorkomt dat wijzigingen die kort vóór een sync
    // zijn gemaakt, gemist worden door de incrementele filter. Simplicate
    // bump't soms updated_at niet bij kleine wijzigingen, waardoor records
    // anders gemist worden.
    $dt = new DateTime($row['started_at']);
    $dt->modify('-7 days');
    return $dt->format('Y-m-d H:i:s');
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
 * Normaliseer een klantnaam voor matching met taken (net als de frontend:
 * trimmen, hoofdletters/tekens negeren).
 */
function normalizeTaskClientName(string $name): string {
    $name = trim($name);
    if ($name === '') return '';
    if (class_exists(\Normalizer::class)) {
        $normalized = \Normalizer::normalize($name, \Normalizer::FORM_D);
        if (is_string($normalized)) $name = $normalized;
    } elseif (function_exists('iconv')) {
        $converted = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $name);
        if (is_string($converted) && $converted !== '') $name = $converted;
    }
    $name = mb_strtolower($name, 'UTF-8');
    return trim(preg_replace('/\p{Mn}+/u', '', $name) ?? $name);
}

/**
 * Fallback voor legacy-taken zonder [[DOSSIER_META]]-blok. Spiegel de
 * regex uit assets/utils.ts (inferLegacyMeta).
 */
function legacyTaskClientName(string $notes, string $title): string {
    $source = $notes !== '' ? $notes : $title;
    if ($source === '') return '';
    if (preg_match('/(?:Klant:\s*)?([A-Z][A-Za-z0-9_ .&-]+(?:BV|B\.V\.|NV|N\.V\.|Holding|Stichting|Vof|VOF)?)/', $source, $matches)) {
        return trim((string)$matches[1]);
    }
    return '';
}

/**
 * Haal de klantnaam uit de opgeslagen taaknotities, zoals parseTaskMeta in de
 * frontend dat doet.
 */
function taskClientNameFromNotes(?string $notes, string $title = ''): string {
    $notes = (string)($notes ?? '');
    if ($notes === '') return legacyTaskClientName('', $title);

    $marker = '[[DOSSIER_META]]';
    if (str_starts_with($notes, $marker)) {
        $newline = strpos($notes, "\n");
        $json = $newline === false
            ? substr($notes, strlen($marker))
            : substr($notes, strlen($marker), $newline - strlen($marker));
        $decoded = json_decode($json, true);
        if (is_array($decoded)) {
            return trim((string)($decoded['client'] ?? ''));
        }
        $note = $newline === false ? '' : substr($notes, $newline + 1);
        return legacyTaskClientName($note, $title);
    }
    return legacyTaskClientName($notes, $title);
}

/**
 * Gedeactiveerde klanten die nog openstaande taken hebben. Taken hebben geen
 * client_id; koppeling gebeurt op klantnaam uit de taakmetadata (of legacy
 * titel/notities). Alleen niet-afgeronde taken tellen mee.
 *
 * @return array<int, array{id:int,name:string,open_tasks:array<int,array{id:int,title:string,status:string,deadline:?string}>}>
 */
function inactiveClientsWithOpenTasks(PDO $pdo): array {
    $clients = $pdo->query(
        "SELECT id, name FROM clients
         WHERE is_active = 0
           AND name IS NOT NULL AND TRIM(name) != ''
           AND (relation_label IS NULL OR (relation_label NOT LIKE '%employee%' AND relation_label NOT LIKE '%medewerker%'))
         ORDER BY name"
    )->fetchAll();

    $clientsById = [];
    $clientIdsByName = [];
    foreach ($clients as $row) {
        $id = (int)$row['id'];
        $name = (string)$row['name'];
        $norm = normalizeTaskClientName($name);
        if ($norm === '') continue;
        $clientsById[$id] = ['id' => $id, 'name' => $name, 'open_tasks' => []];
        $clientIdsByName[$norm][] = $id;
    }
    if ($clientsById === []) return [];

    $taskStmt = $pdo->query(
        "SELECT id, title, status, deadline, notes FROM tasks
         WHERE status NOT IN ('Afgerond', 'gereed')
         ORDER BY (deadline IS NULL), deadline, id"
    );
    foreach ($taskStmt as $task) {
        $taskClientName = taskClientNameFromNotes($task['notes'] ?? '', (string)($task['title'] ?? ''));
        $norm = normalizeTaskClientName($taskClientName);
        if ($norm === '' || !isset($clientIdsByName[$norm])) continue;
        $item = [
            'id' => (int)$task['id'],
            'title' => (string)($task['title'] ?? ''),
            'status' => (string)($task['status'] ?? ''),
            'deadline' => $task['deadline'] ?? null,
        ];
        foreach ($clientIdsByName[$norm] as $clientId) {
            $clientsById[$clientId]['open_tasks'][] = $item;
        }
    }

    return array_values(array_filter($clientsById, static fn(array $client): bool => count($client['open_tasks']) > 0));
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
    $relationNumber = normalizeSimplicateClientNumber($person['relation_number'] ?? null);

    $relationLabel = $person['relation_type']['label'] ?? null;
    $relationManager = $person['relation_manager']['name'] ?? null;
    $accountant = simplicateCustomFieldValue($person, 'accountant');
    $assistantAccountant = simplicateCustomFieldValue($person, 'assistant_accountant');

    [$street, $houseNumber, $addition, $postcode, $city] = mapSimplicateAddress($person['address'] ?? null);
    $country = simplicateCountryCode($person['address'] ?? null);

    // Controleer of record al bestaat
    $stmt = $pdo->prepare('SELECT id, is_active FROM clients WHERE simplicate_id = ?');
    $stmt->execute([$simplicateId]);
    $existing = $stmt->fetch();

    if ($existing) {
        // Update bestaand record
        $stmt = $pdo->prepare('UPDATE clients SET name = ?, first_name = ?, last_name_prefix = ?, last_name = ?, email = ?, phone = ?, birthdate = ?, street = ?, house_number = ?, addition = ?, postcode = ?, city = ?, country = COALESCE(?, country), client_number = COALESCE(?, client_number), is_active = ?, type = ?, relation_label = ?, relation_manager = ?, accountant = ?, assistant_accountant = ?, synced_at = NOW() WHERE id = ?');
        $stmt->execute([$fullName, $firstName, $prefix, $lastName, $email, $phone, $birthdate, $street, $houseNumber, $addition, $postcode, $city, $country, $relationNumber, $isActive, 'person', $relationLabel, $relationManager, $accountant, $assistantAccountant, $existing['id']]);

        // Was actief, nu inactief
        if ($existing['is_active'] && !$isActive) {
            return 'deactivated';
        }
        return 'updated';
    }

    // Nieuw record aanmaken
    $stmt = $pdo->prepare('INSERT INTO clients (name, first_name, last_name_prefix, last_name, email, phone, birthdate, street, house_number, addition, postcode, city, country, client_number, simplicate_id, type, relation_label, relation_manager, accountant, assistant_accountant, is_active, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())');
    $stmt->execute([$fullName, $firstName, $prefix, $lastName, $email, $phone, $birthdate, $street, $houseNumber, $addition, $postcode, $city, $country, $relationNumber, $simplicateId, 'person', $relationLabel, $relationManager, $accountant, $assistantAccountant, $isActive]);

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
    $relationNumber = normalizeSimplicateClientNumber($org['relation_number'] ?? null);
    $relationManager = $org['relation_manager']['name'] ?? null;
    $accountant = simplicateCustomFieldValue($org, 'accountant');
    $assistantAccountant = simplicateCustomFieldValue($org, 'assistant_accountant');
    $kvk = normalizeSimplicateKvk($org['coc_code'] ?? null);
    $simplicateForm = simplicateLegalForm($org);

    // Simplicate gebruikt visiting_address voor organisaties.
    [$street, $houseNumber, $addition, $postcode, $city] = mapSimplicateAddress($org['visiting_address'] ?? null);
    $country = simplicateCountryCode($org['visiting_address'] ?? null);

    // Controleer of record al bestaat
    $stmt = $pdo->prepare('SELECT id, is_active, legal_form FROM clients WHERE simplicate_id = ?');
    $stmt->execute([$simplicateId]);
    $existing = $stmt->fetch();

    if ($existing) {
        // Bestaande (handmatig ingestelde) rechtsvorm niet overschrijven; anders
        // eerst de Rechtsvorm1 uit Simplicate gebruiken, dan pas de naam.
        $legalForm = ($existing['legal_form'] ?? null) !== null ? $existing['legal_form'] : ($simplicateForm ?? legalFormFromName($name));
        $stmt = $pdo->prepare('UPDATE clients SET name = ?, email = ?, phone = ?, street = ?, house_number = ?, addition = ?, postcode = ?, city = ?, country = COALESCE(?, country), client_number = COALESCE(?, client_number), is_active = ?, type = ?, legal_form = ?, relation_manager = ?, accountant = ?, assistant_accountant = ?, kvk_number = COALESCE(?, kvk_number), synced_at = NOW() WHERE id = ?');
        $stmt->execute([$name, $email, $phone, $street, $houseNumber, $addition, $postcode, $city, $country, $relationNumber, $isActive, 'organization', $legalForm, $relationManager, $accountant, $assistantAccountant, $kvk, $existing['id']]);

        if ($existing['is_active'] && !$isActive) {
            return 'deactivated';
        }
        return 'updated';
    }

    $stmt = $pdo->prepare('INSERT INTO clients (name, email, phone, street, house_number, addition, postcode, city, country, client_number, simplicate_id, type, legal_form, relation_manager, accountant, assistant_accountant, is_active, kvk_number, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())');
    $stmt->execute([$name, $email, $phone, $street, $houseNumber, $addition, $postcode, $city, $country, $relationNumber, $simplicateId, 'organization', $simplicateForm ?? legalFormFromName($name), $relationManager, $accountant, $assistantAccountant, $isActive, $kvk]);

    return 'created';
}

/**
 * Normaliseer een KvK-nummer uit Simplicate (coc_code) naar een losse cijferreeks.
 * Whitespace, punten en streepjes worden verwijderd; leeg wordt null.
 */
function normalizeSimplicateKvk(mixed $value): ?string {
    if ($value === null) return null;
    $value = trim((string)$value);
    if ($value === '') return null;
    $clean = preg_replace('/[\s.\\-]+/u', '', $value) ?? $value;
    return $clean === '' ? null : $clean;
}

/**
 * Lees de rechtsvorm uit het custom field 'Rechtsvorm1' (of 'Rechtsvorm') van een
 * Simplicate-organisatie en vertaal die naar de interne short-code. Geeft null
 * als Simplicate geen (herkenbare) rechtsvorm heeft.
 */
function simplicateLegalForm(array $org): ?string {
    $customFields = $org['custom_fields'] ?? [];
    if (!is_array($customFields)) return null;

    $label = null;
    foreach ($customFields as $field) {
        if (!is_array($field)) continue;
        if (($field['name'] ?? '') !== 'Rechtsvorm1' && ($field['label'] ?? '') !== 'Rechtsvorm1') continue;
        $valueName = $field['value_name'] ?? null;
        if (is_string($valueName) && trim($valueName) !== '') {
            $label = trim($valueName);
            break;
        }
        $value = $field['value'] ?? null;
        if ($value !== null) {
            foreach (($field['options'] ?? []) as $option) {
                if (is_array($option) && ($option['value'] ?? null) === $value && !empty($option['label'])) {
                    $label = (string)$option['label'];
                    break 2;
                }
            }
        }
    }

    if ($label === null) return null;
    return legalFormFromSimplicateLabel($label);
}

/**
 * Haal de naam uit een Simplicate custom field (bijv. 'accountant' of
 * 'assistant_accountant') op basis van de custom_fields van een record.
 * Voor gerelateerde velden (render_type related_employee) is display_value
 * de naam; anders is de waarde zelf de naam. Geeft null als het veld
 * ontbreekt of onvuldig is.
 */
function simplicateCustomFieldValue(array $record, string $fieldName): ?string {
    $customFields = $record['custom_fields'] ?? null;
    if (!is_array($customFields)) return null;
    foreach ($customFields as $field) {
        if (!is_array($field)) continue;
        if (strcasecmp((string)($field['name'] ?? ''), $fieldName) !== 0) continue;
        $value = $field['display_value'] ?? null;
        if (is_string($value) && trim($value) !== '') return trim($value);
        $value = $field['value'] ?? null;
        if (is_string($value) && trim($value) !== '' && !str_contains($value, ':')) return trim($value);
    }
    return null;
}

/**
 * Vertaal een Simplicate-rechtsvorm-label (dropdownwaarde) naar de interne code.
 */
function legalFormFromSimplicateLabel(string $label): ?string {
    $l = mb_strtolower(trim($label), 'UTF-8');
    $l = preg_replace('/\s+/', ' ', $l) ?? $l;

    $match = [
        'eenmanszaak' => 'eenmanszaak',
        'besloten vennootschap' => 'bv',
        'b.v.' => 'bv',
        'bv' => 'bv',
        'naamloze vennootschap' => 'nv',
        'n.v.' => 'nv',
        'nv' => 'nv',
        'vennootschap onder firma' => 'vof',
        'v.o.f.' => 'vof',
        'vof' => 'vof',
        'commanditaire vennootschap' => 'cv',
        'c.v.' => 'cv',
        'cv' => 'cv',
        'maatschap' => 'maatschap',
        'mts.' => 'maatschap',
        'stichting' => 'stichting',
        'vereniging' => 'vereniging',
        'coöperatie' => 'cooperatie',
        'cooperatie' => 'cooperatie',
    ];
    return $match[$l] ?? null;
}

function normalizeSimplicateClientNumber(mixed $value): ?string {
    if (!is_string($value) && !is_int($value)) {
        return null;
    }

    $value = trim((string)$value);
    return $value === '' ? null : $value;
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

/**
 * Lees de ISO-landcode uit een Simplicate-adresobject (country_code, bijv.
 * 'NL'). Geeft null als het adres of de code ontbreekt.
 */
function simplicateCountryCode(mixed $address): ?string {
    if (!is_array($address)) return null;
    // Sommige oude responses bevatten een lijst; de actuele API retourneert een object.
    if (isset($address[0]) && is_array($address[0])) {
        $address = $address[0];
    }
    $code = trim((string)($address['country_code'] ?? ''));
    return $code === '' ? null : mb_strtoupper($code, 'UTF-8');
}

/**
 * Vertaal een ISO-landcode naar de Nederlandse landnaam voor de WWFT-prefill.
 * Valt terug op het opgeschoonde Simplicate-label ("Country_The Netherlands"
 * wordt "The Netherlands") en daarna op de code zelf, zodat er nooit
 * stilzwijgend niets wordt ingevuld terwijl er wel een land bekend is.
 */
function simplicateCountryName(?string $code, mixed $label = null): ?string {
    $names = [
        'NL' => 'Nederland',
        'BE' => 'België',
        'DE' => 'Duitsland',
        'FR' => 'Frankrijk',
        'LU' => 'Luxemburg',
        'GB' => 'Verenigd Koninkrijk',
        'UK' => 'Verenigd Koninkrijk',
        'IE' => 'Ierland',
        'ES' => 'Spanje',
        'PT' => 'Portugal',
        'IT' => 'Italië',
        'AT' => 'Oostenrijk',
        'CH' => 'Zwitserland',
        'PL' => 'Polen',
        'SE' => 'Zweden',
        'DK' => 'Denemarken',
        'NO' => 'Noorwegen',
        'FI' => 'Finland',
        'US' => 'Verenigde Staten',
    ];
    if ($code !== null && $code !== '' && isset($names[mb_strtoupper($code, 'UTF-8')])) {
        return $names[mb_strtoupper($code, 'UTF-8')];
    }
    if (is_string($label)) {
        $clean = trim(preg_replace('/^country_/i', '', $label) ?? '');
        $clean = str_replace('_', ' ', $clean);
        if ($clean !== '') return $clean;
    }
    if ($code !== null && $code !== '') return $code;
    return null;
}

/**
 * Stel één adresregel samen uit straat, huisnummer en toevoeging, met
 * dezelfde regel als de export: lege delen vallen weg ("Hoofdstraat 12 A").
 */
function composeSimplicateAddressLine(?string $street, ?string $houseNumber, ?string $addition): ?string {
    $parts = array_filter(
        [trim((string)($street ?? '')), trim((string)($houseNumber ?? '')), trim((string)($addition ?? ''))],
        static fn($part) => $part !== ''
    );
    if ($parts === []) return null;
    return implode(' ', $parts);
}
