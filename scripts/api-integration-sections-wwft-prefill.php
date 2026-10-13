<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-wwft-prefill.php
 *
 * WWFT/AMLR: Simplicate-prefill van Algemene gegevens bij het aanmaken.
 *
 * KvK en rechtsvorm kwamen al uit Simplicate; statutaire naam, handelsnaam,
 * vestigingsadres, postcode, plaats en land ook. Alles is een bewerkbare
 * default: de reviewer verifieert expliciet en blijft eindverantwoordelijk.
 * De tests gebruiken lokale sync-data (geen live Simplicate-calls).
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Simplicate-prefill Algemene gegevens
 */
function section_wwft_prefill_simplicate(TestContext $ctx): void
{
    extract($ctx->bind());

    $t->section('WWFT prefill Simplicate');

    // Contract: de sync bewaart de ISO-landcode op clients.country (migratie 063).
    $cols = $integrationPdo->query('SHOW COLUMNS FROM clients')->fetchAll(PDO::FETCH_COLUMN);
    $t->ok('F-prefill clients.country bestaat', in_array('country', $cols, true));

    // Fixture: organisatie met volledige sync-data, zonder simplicate_id
    // (dus altijd lokaal, nooit een live call).
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT prefill $stamp",
        'client_number' => 'PF' . substr($stamp, -10),
        'birthdate' => '1990-05-05',
        'force' => true,
    ]);
    $prefillClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('F-prefill fixtureklant aangemaakt', $prefillClientId > 0);
    $integrationPdo->prepare("UPDATE clients SET type = 'organization', name = 'Prefill BV', kvk_number = '12345678', legal_form = 'bv', street = 'Hoofdstraat', house_number = '12', addition = 'A', postcode = '1234 AB', city = 'Venlo', country = 'NL', simplicate_id = '' WHERE id = ?")
        ->execute([$prefillClientId]);

    $r = $admin->request('GET', '/api/wwft.php?action=simplicate&client_id=' . $prefillClientId);
    $t->status($r, 'F-prefill simplicate-actie lukt', 200);
    $info = $r['json']['data'] ?? [];
    $t->eq('F-prefill KvK', $info['kvk_number'] ?? null, '12345678');
    $t->eq('F-prefill rechtsvorm', $info['legal_form'] ?? null, 'bv');
    $t->eq('F-prefill statutaire naam', $info['statutory_name'] ?? null, 'Prefill BV');
    $t->eq('F-prefill handelsnaam', $info['trade_name'] ?? null, 'Prefill BV');
    $t->eq('F-prefill adresregel', $info['entity_address_line'] ?? null, 'Hoofdstraat 12 A');
    $t->eq('F-prefill postcode', $info['entity_postal_code'] ?? null, '1234 AB');
    $t->eq('F-prefill plaats', $info['entity_city'] ?? null, 'Venlo');
    $t->eq('F-prefill land uit ISO-code', $info['entity_country'] ?? null, 'Nederland');

    // Landmapping: onbekende code valt terug op de code zelf.
    $integrationPdo->prepare('UPDATE clients SET country = ? WHERE id = ?')->execute(['XX', $prefillClientId]);
    $r = $admin->request('GET', '/api/wwft.php?action=simplicate&client_id=' . $prefillClientId);
    $t->eq('F-prefill onbekende landcode valt terug op de code', $r['json']['data']['entity_country'] ?? null, 'XX');
    $integrationPdo->prepare('UPDATE clients SET country = ? WHERE id = ?')->execute(['BE', $prefillClientId]);
    $r = $admin->request('GET', '/api/wwft.php?action=simplicate&client_id=' . $prefillClientId);
    $t->eq('F-prefill BE wordt België', $r['json']['data']['entity_country'] ?? null, 'België');
    $integrationPdo->prepare('UPDATE clients SET country = ? WHERE id = ?')->execute(['NL', $prefillClientId]);

    // Eenmanszaak: geen statutaire naam (natuurlijk persoon), wel handelsnaam.
    $integrationPdo->prepare("UPDATE clients SET legal_form = 'eenmanszaak' WHERE id = ?")->execute([$prefillClientId]);
    $r = $admin->request('GET', '/api/wwft.php?action=simplicate&client_id=' . $prefillClientId);
    $t->eq(
        'F-prefill eenmanszaak heeft geen statutaire naam',
        array_key_exists('statutory_name', $r['json']['data'] ?? []) ? $r['json']['data']['statutory_name'] : 'sleutel ontbreekt',
        null
    );
    $t->eq('F-prefill eenmanszaak heeft wel handelsnaam', $r['json']['data']['trade_name'] ?? null, 'Prefill BV');
    $integrationPdo->prepare("UPDATE clients SET legal_form = 'bv' WHERE id = ?")->execute([$prefillClientId]);

    // Particulier: geen entiteitsgegevens.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT prefill persoon $stamp",
        'client_number' => 'PP' . substr($stamp, -10),
        'birthdate' => '1990-05-05',
        'force' => true,
    ]);
    $personClientId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('GET', '/api/wwft.php?action=simplicate&client_id=' . $personClientId);
    $personInfo = $r['json']['data'] ?? [];
    foreach (['statutory_name', 'trade_name', 'entity_address_line', 'entity_postal_code', 'entity_city', 'entity_country'] as $field) {
        $t->eq(
            "F-prefill particulier heeft geen $field",
            array_key_exists($field, $personInfo) ? $personInfo[$field] : 'sleutel ontbreekt',
            null
        );
    }

    // Aanmaken met prefill: velden + herkomst worden opgeslagen.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $prefillClientId,
        'kvk_number' => '12345678',
        'legal_form' => 'bv',
        'statutory_name' => 'Prefill BV',
        'trade_name' => 'Prefill BV',
        'entity_address_line' => 'Hoofdstraat 12 A',
        'entity_postal_code' => '1234 AB',
        'entity_city' => 'Venlo',
        'entity_country' => 'Nederland',
        'entity_data_source' => 'Simplicate',
    ]);
    $t->status($r, 'F-prefill dossier aanmaken met entiteitsgegevens', 200);
    $prefillDossierId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('F-prefill dossier id > 0', $prefillDossierId > 0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $prefillDossierId);
    $detail = $r['json']['data'] ?? [];
    $t->eq('F-prefill dossier bewaart statutaire naam', $detail['statutory_name'] ?? null, 'Prefill BV');
    $t->eq('F-prefill dossier bewaart handelsnaam', $detail['trade_name'] ?? null, 'Prefill BV');
    $t->eq('F-prefill dossier bewaart adresregel', $detail['entity_address_line'] ?? null, 'Hoofdstraat 12 A');
    $t->eq('F-prefill dossier bewaart postcode', $detail['entity_postal_code'] ?? null, '1234 AB');
    $t->eq('F-prefill dossier bewaart plaats', $detail['entity_city'] ?? null, 'Venlo');
    $t->eq('F-prefill dossier bewaart land', $detail['entity_country'] ?? null, 'Nederland');
    $t->eq('F-prefill dossier bewaart de herkomst', $detail['entity_data_source'] ?? null, 'Simplicate');

    // Grenzen: entiteitsgegevens bij een particulier worden geweigerd.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $personClientId,
        'statutory_name' => 'Mag niet',
    ]);
    $t->status($r, 'F-prefill entiteitsgegevens bij particulier geweigerd', 400);

    // Grenzen: te lange waarden en een statutaire naam bij eenmanszaak.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT prefill eenmanszaak $stamp",
        'client_number' => 'PE' . substr($stamp, -10),
        'birthdate' => '1990-05-05',
        'force' => true,
    ]);
    $soleClientId = (int)($r['json']['data']['id'] ?? 0);
    $integrationPdo->prepare("UPDATE clients SET type = 'organization' WHERE id = ?")->execute([$soleClientId]);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $soleClientId,
        'legal_form' => 'eenmanszaak',
        'statutory_name' => 'Mag niet bij eenmanszaak',
    ]);
    $t->status($r, 'F-prefill statutaire naam bij eenmanszaak geweigerd', 400);

    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT prefill lang $stamp",
        'client_number' => 'PL' . substr($stamp, -10),
        'birthdate' => '1990-05-05',
        'force' => true,
    ]);
    $longClientId = (int)($r['json']['data']['id'] ?? 0);
    $integrationPdo->prepare("UPDATE clients SET type = 'organization' WHERE id = ?")->execute([$longClientId]);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $longClientId,
        'statutory_name' => str_repeat('s', 201),
    ]);
    $t->status($r, 'F-prefill te lange statutaire naam geweigerd', 400);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $longClientId,
        'entity_postal_code' => str_repeat('1', 21),
    ]);
    $t->status($r, 'F-prefill te lange postcode geweigerd', 400);

    $ctx->absorb(get_defined_vars());
}
