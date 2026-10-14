<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-wwft-identity.php
 *
 * WWFT/AMLR: identificatie en verificatie, en de toepasselijke
 * onderzoeksstappen per cliëntcategorie.
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Identificatie en verificatie (P1-02)
 */
function section_identificatie_en_verificatie_p1_02(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Identificatie en verificatie (P1-02) ----------
    // Sinds migratie 052 is identificatie een harde voorwaarde voor
    // goedkeuring. Deze tests bewijzen dat de server de gegevens
    // canonicaliseert, actorvelden server-side beheert en de gate consistent
    // met de snapshot toepast.
    $t->section('Identificatie en verificatie (P1-02)');

    [, $id1] = $freshDossier(8);
    // De fixture bevat standaard al een identificatie; leeg die om de gate zelf
    // te kunnen toetsen.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [],
    ]);
    $t->status($r, 'identificatie legen', 200);

    // Zonder identificatie is een volledig dossier niet goedkeurbaar.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $id1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot blokkeert zonder identificatie', $wf['approval_ready'] ?? null, false);
    $t->matches(
        'snapshot benoemt de ontbrekende identificatie',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/identificatie/i'
    );
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $id1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder identificatie -> 400', $r['httpCode'], 400);

    // Een lege lijst is toegestaan om vast te leggen, maar maakt niet
    // goedkeurbaar.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [],
    ]);
    $t->status($r, 'lege personenlijst opslaan lukt', 200);

    // Twee personen in één keer: de endpoint vervangt de hele lijst.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [
            [
                'role' => 'REPRESENTATIVE',
                'fullName' => 'De Vries, P.',
                'documentType' => 'ID_CARD',
                'documentNumber' => 'ID1234567',
                'documentIssueDate' => '2024-03-01',
                'documentValidUntil' => '2032-03-01',
                'identifiedAt' => '2026-03-01',
                'verificationMethod' => 'DOCUMENT',
                'birthDate' => '1980-02-03',
                'birthPlace' => 'Rotterdam',
                'gender' => 'M',
                'nationality' => 'NEDERLANDSCHE',
                'addressLine' => 'Dorpsstraat 1',
                'postalCode' => '3011AA',
                'city' => 'Rotterdam',
                'phoneFixed' => '0101234567',
                'phoneMobile' => '0612345678',
                'email' => 'p.dvries@example.nl',
                'evidenceReference' => 'Scan 001',
            ],
            [
                'role' => 'CLIENT',
                'fullName' => 'Bakker, J.',
                'documentType' => 'PASSPORT',
                'documentNumber' => 'NXT7654321',
                'documentIssueDate' => '2024-04-01',
                'documentValidUntil' => '2032-04-01',
                'identifiedAt' => '2026-03-01',
                'verificationMethod' => 'DOCUMENT',
            ],
        ],
    ]);
    $t->status($r, 'twee personen in één keer opslaan', 200);

    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id1);
    $persons = $r['json']['data'] ?? [];
    $t->eq('twee personen opgeslagen', count($persons), 2);

    $rep = null;
    foreach ($persons as $p) {
        if (($p['role'] ?? '') === 'REPRESENTATIVE') $rep = $p;
    }
    $t->ok('vertegenwoordiger teruggegeven', is_array($rep));
    $t->eq('volledige naam bewaard', $rep['fullName'] ?? null, 'De Vries, P.');
    $t->eq('geboortedatum bewaard', $rep['birthDate'] ?? null, '1980-02-03');
    $t->eq('geslacht bewaard', $rep['gender'] ?? null, 'M');
    $t->eq('adres bewaard', $rep['addressLine'] ?? null, 'Dorpsstraat 1');
    $t->eq('e-mail bewaard', $rep['email'] ?? null, 'p.dvries@example.nl');
    $t->eq('bewijsverwijzing bewaard', $rep['evidenceReference'] ?? null, 'Scan 001');
    $t->eq('bronformulier vastgelegd', $rep['sourceForm'] ?? null, 'P1-02');
    $t->eq('bronversie vastgelegd', $rep['sourceFormVersion'] ?? null, '1 februari 2022');
    $t->eq('niet-verlopen bewijs gemarkeerd', $rep['documentExpired'] ?? null, false);
    $t->eq('BSN wordt niet opgeslagen', array_key_exists('bsn', $rep ?? []), false);

    // Een client die het bronformulier wil overschrijven wordt genegeerd.
    $actorBefore = (int)($rep['identifiedBy'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [array_merge($rep, [
            'sourceForm' => 'VREEMD-01',
            'sourceFormVersion' => '9.9',
            'identifiedBy' => 0,
        ])],
    ]);
    $t->status($r, 'overschrijven bronformulier wordt geaccepteerd', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id1);
    $rep = null;
    foreach (($r['json']['data'] ?? []) as $p) {
        if (($p['role'] ?? '') === 'REPRESENTATIVE') $rep = $p;
    }
    $t->eq('client kan bronformulier niet wijzigen', $rep['sourceForm'] ?? null, 'P1-02');
    $t->eq('client kan bronversie niet wijzigen', $rep['sourceFormVersion'] ?? null, '1 februari 2022');
    $t->eq('client kan identified_by niet wijzigen', (int)($rep['identifiedBy'] ?? 0), $actorBefore);
    // De client mag identifiedBy niet kiezen: de server wijst de beheerder toe.
    $t->ok('identified_by server-side gezet', ((int)($rep['identifiedBy'] ?? 0)) > 0);
    $clientKey = null;
    foreach ($persons as $p) {
        if (($p['role'] ?? '') === 'CLIENT') $clientKey = $p['personKey'] ?? null;
    }
    $t->ok('server wijst person_key toe', is_string($clientKey) && $clientKey !== '');

    // herschrijven met dezelfde person_key behoudt degene die geïdentificeerd heeft.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id1,
        'persons' => [
            array_merge($rep, ['personKey' => $rep['personKey'], 'identifiedBy' => 999999]),
            [
                'personKey' => $clientKey,
                'role' => 'CLIENT',
                'fullName' => 'Bakker, Jeroen',
                'documentType' => 'PASSPORT',
                'documentNumber' => 'NXT7654321',
                'documentIssueDate' => '2024-04-01',
                'documentValidUntil' => '2032-04-01',
                'identifiedAt' => '2026-03-01',
            ],
        ],
    ]);
    $t->status($r, 'lijst herschrijven lukt', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id1);
    $after = $r['json']['data'] ?? [];
    $t->eq('personen blijven behouden bij herschrijven', count($after), 2);
    // De server sorteert op rol, niet op de volgorde waarin de client ze stuurt.
    $byRole = [];
    foreach ($after as $p) $byRole[$p['role']] = $p;
    $t->eq(
        'clientwijziging overschrijft identified_by niet',
        (int)($byRole['CLIENT']['identifiedBy'] ?? 0),
        (int)($rep['identifiedBy'] ?? 0)
    );
    $t->eq('naamwijziging opgeslagen', $byRole['CLIENT']['fullName'] ?? null, 'Bakker, Jeroen');

    // Nu is het dossier goedkeurbaar.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $id1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = true met identificatie', $wf['approval_ready'] ?? null, true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $id1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met identificatie -> 200', $r['httpCode'], 200);

    // Validatie: verplichte velden.
    [, $id2] = $freshDossier(8);
    $base = [
        'role' => 'CLIENT',
        'fullName' => 'Smit, A.',
        'documentType' => 'PASSPORT',
        'documentNumber' => 'NXT9999999',
        'documentIssueDate' => '2024-06-01',
        'documentValidUntil' => '2034-06-01',
        'identifiedAt' => '2026-06-01',
    ];
    foreach (['role', 'fullName', 'documentType', 'documentNumber'] as $field) {
        $person = $base;
        unset($person[$field]);
        $r = $admin->request('POST', '/api/wwft.php', [
            'action' => 'identity_verifications',
            'dossier_id' => $id2,
            'persons' => [$person],
        ]);
        $t->eq("ontbrekend $field -> 400", $r['httpCode'], 400);
    }

    // Ongeldige enums.
    foreach (['role' => 'ADMIN', 'documentType' => 'RIJBEWIJS', 'gender' => 'X'] as $field => $value) {
        $person = array_merge($base, [$field => $value]);
        $r = $admin->request('POST', '/api/wwft.php', [
            'action' => 'identity_verifications',
            'dossier_id' => $id2,
            'persons' => [$person],
        ]);
        $t->eq("ongeldige $field -> 400", $r['httpCode'], 400);
    }

    // Ongeldige data.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id2,
        'persons' => [array_merge($base, ['identifiedAt' => '01-06-2026'])],
    ]);
    $t->eq('ongeldig datumformaat -> 400', $r['httpCode'], 400);

    // Een bewijs dat op de identificatiedatum al verlopen was, is onlogisch.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id2,
        'persons' => [array_merge($base, [
            'identifiedAt' => '2026-01-01',
            'documentValidUntil' => '2025-01-01',
        ])],
    ]);
    $t->eq('bewijs al verlopen bij identificatie -> 400', $r['httpCode'], 400);

    // Een geweigerde lijst mag de bestaande vastlegging niet raken.
    $r = saveIdentityVerification($admin, $id2, ['role' => 'CONTACT', 'fullName' => 'Visser, K.']);
    $t->status($r, 'geldige persoon opslaan', 200);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id2,
        'persons' => [array_merge($base, ['documentNumber' => ''])],
    ]);
    $t->eq('lege documentnummer -> 400', $r['httpCode'], 400);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id2);
    $t->eq('geweigerde lijst wijzigt niets', count($r['json']['data'] ?? []), 1);
    $t->eq('oude persoon intact', $r['json']['data'][0]['fullName'] ?? null, 'Visser, K.');

    // Een nu-verlopen bewijs blokkeert de goedkeuring met een eigen reden.
    [, $id3] = $freshDossier(8);
    $r = saveIdentityVerification($admin, $id3, [
        'documentValidUntil' => '2025-01-01',
        'identifiedAt' => '2025-01-01',
    ]);
    $t->status($r, 'verlopen persoon opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id3);
    $t->eq('verlopen bewijs gemarkeerd', $r['json']['data'][0]['documentExpired'] ?? null, true);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $id3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('verlopen bewijs blokkeert goedkeuring', $wf['approval_ready'] ?? null, false);
    $t->matches(
        'snapshot benoemt het verlopen bewijs',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/verlopen/i'
    );
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $id3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met verlopen bewijs -> 400', $r['httpCode'], 400);

    // De lijst is vervangend: verwijderen van alle personen werkt.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $id3,
        'persons' => [],
    ]);
    $t->status($r, 'personen verwijderen lukt', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $id3);
    $t->eq('lijst leeg na verwijderen', count($r['json']['data'] ?? []), 0);


    $ctx->absorb(get_defined_vars());
}

/**
 * Toepasselijke onderzoeksstappen per cliëntcategorie
 */
function section_toepasselijke_onderzoeksstappen_per_cli_(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Toepasselijke onderzoeksstappen per cliëntcategorie ----------
    // Wwft/AMLR-cliëntenonderzoek: de server leidt uit de cliëntgegevens af welke
    // stappen van toepassing zijn. Particulieren en eenmanszaken zijn natuurlijke
    // personen: de structuurstappen (KvK, Organogram, Tekenbevoegden, UBO)
    // vervallen dan en de goedkeuringsgate eist alleen de toepasselijke stappen.

    $t->section('WWFT/AMLR - Toepasselijke stappen per categorie');

    // 1. Onbekend type (geen duidelijk natuurlijke-persoon-kenmerk) ->
    //    conservatief het volledige 8-stappenonderzoek.
    [, $catOrgId] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catOrgId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('onbekend type -> categorie rechtspersoon', $wf['client_category'] ?? null, 'rechtspersoon');
    $t->eq('onbekend type -> alle stappen van toepassing', $wf['applicable_steps'] ?? null, [1, 2, 3, 4, 5, 6, 7, 8]);
    $t->eq('onbekend type -> alle stappen open', count($wf['missing_steps'] ?? []), 8);

    // 2. Particulier (type=person, geen rechtsvorm) -> alleen kernstappen 5-8.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT Particulier $stamp",
        'client_number' => 'PP-' . substr($stamp, -12),
        'birthdate' => '1991-07-07',
        'force' => true,
    ]);
    $t->ok('particuliere testklant aanmaken', ($r['json']['ok'] ?? null) === true);
    $catPersonClientId = (int)($r['json']['data']['id'] ?? 0);
    $setType = $integrationPdo->prepare('UPDATE clients SET type = ? WHERE id = ?');
    $setType->execute(['person', $catPersonClientId]);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $catPersonClientId]);
    $catPersonId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catPersonId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('particulier -> categorie particulier', $wf['client_category'] ?? null, 'particulier');
    $t->eq('particulier -> kernstappen 5-8 van toepassing', $wf['applicable_steps'] ?? null, [5, 6, 7, 8]);
    $t->eq('particulier -> alleen kernstappen open', $wf['missing_steps'] ?? null, [5, 6, 7, 8]);
    // De gate negeert niet-toepasselijke stappen: stap 1 gereed zetten telt niet.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catPersonId, [
        'dossier_status' => 'goedgekeurd',
        'steps' => [['step_number' => 1, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => 'Niet-toepasselijke stap afgerond.']],
    ]);
    $t->eq('particulier goedgekeurd met alleen stap 1 -> 400', $r['httpCode'], 400);
    $t->matches('foutmelding noemt de open kernstappen', (string)($r['json']['error'] ?? ''), '/5, 6, 7, 8/');
    // Een particulier kan goedkeuren met alleen 5-8 + inhoud + identificatie.
    $coreSteps = [];
    foreach ([5, 6, 7, 8] as $n) {
        $coreSteps[] = ['step_number' => $n, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => "Kernstap $n afgerond (particulier integratietest)."];
    }
    saveIdentityVerification($admin, $catPersonId);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catPersonId, [
        'steps' => $coreSteps,
        'purpose' => 'Integratietest particulier: aangifte inkomstenbelasting.',
        'conclusion' => 'Integratietest particulier: geen verhoogd risico.',
        'decision' => 'Integratietest particulier: relatie aangegaan.',
        'cdd_form' => 'standaard',
        'cdd_form_reason' => 'Regulier onderzoek (integratietest particulier).',
    ]);
    $t->status($r, 'kernstappen particulier gereed zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catPersonId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('particulier goedkeurbaar zonder structuurstappen', $wf['approval_ready'] ?? null, true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catPersonId, ['dossier_status' => 'goedgekeurd']);
    $t->eq('particulier goedgekeurd -> 200', $r['httpCode'], 200);

    // 3. Eenmanszaak -> KvK-controle (stap 1) plus kernstappen 5-8.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT EZ Client $stamp",
        'client_number' => 'EM-' . substr($stamp, -12),
        'birthdate' => '1992-08-08',
        'legal_form' => 'eenmanszaak',
        'force' => true,
    ]);
    $t->ok('eenmanszaak testklant aanmaken', ($r['json']['ok'] ?? null) === true);
    $catEzClientId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $catEzClientId,
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'eenmanszaak dossier aanmaken', 200);
    $catEzId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catEzId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('eenmanszaak -> categorie eenmanszaak', $wf['client_category'] ?? null, 'eenmanszaak');
    $t->eq('eenmanszaak -> stap 1 + kernstappen van toepassing', $wf['applicable_steps'] ?? null, [1, 5, 6, 7, 8]);
    $t->eq('eenmanszaak -> stap 1 en kernstappen open', $wf['missing_steps'] ?? null, [1, 5, 6, 7, 8]);
    // Kernstappen zonder KvK-controle zijn onvoldoende.
    saveIdentityVerification($admin, $catEzId);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catEzId, [
        'steps' => $coreSteps,
        'purpose' => 'Integratietest eenmanszaak.',
        'conclusion' => 'Integratietest eenmanszaak: laag risico.',
        'decision' => 'Integratietest eenmanszaak: relatie aangegaan.',
        'cdd_form' => 'standaard',
        'cdd_form_reason' => 'Regulier onderzoek (integratietest eenmanszaak).',
    ]);
    $t->status($r, 'eenmanszaak kernstappen gereed zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catEzId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('eenmanszaak niet goedkeurbaar zonder KvK-stap', $wf['approval_ready'] ?? null, false);
    $t->matches('KvK-stap wordt genoemd als nog open', json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE), '/nog open: 1/');
    // Stap 1 gereed zetten; omdat een rechtsvorm is ingesteld is ook een KvK-nummer
    // vereist om het dossier goed te kunnen keuren.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catEzId, [
        'steps' => array_merge(
            [['step_number' => 1, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => 'KvK-controle eenmanszaak afgerond.']],
            $coreSteps
        ),
        'kvk_number' => '12345678',
    ]);
    $t->status($r, 'eenmanszaak volledig gereed zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $catEzId);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('eenmanszaak goedkeurbaar met KvK-stap', $wf['approval_ready'] ?? null, true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $catEzId, ['dossier_status' => 'goedgekeurd']);
    $t->eq('eenmanszaak goedgekeurd -> 200', $r['httpCode'], 200);

    // 4. Wijze van identificatie (fase 3.2, P2-2): in persoon, op afstand of
    //    overgenomen. Afstand alleen bij laag/normaal risico; overname vereist
    //    een reden. Een leeg veld betekent: niet vastgelegd.
    [, $modeId] = $freshDossier(0);
    $r = saveIdentityVerification($admin, $modeId, ['identificationMode' => 'in_person']);
    $t->status($r, 'identificatie in persoon opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $modeId);
    $stored = $r['json']['data'][0] ?? [];
    $t->eq('wijze in persoon bewaard', $stored['identificationMode'] ?? null, 'in_person');
    $t->eq(
        'reden zonder overname null',
        array_key_exists('modeReason', $stored) ? $stored['modeReason'] : 'sleutel ontbreekt',
        null
    );

    // Afstand mag bij normaal risico (standaard bij een vers dossier).
    $r = saveIdentityVerification($admin, $modeId, ['identificationMode' => 'remote']);
    $t->status($r, 'identificatie op afstand bij normaal risico opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $modeId);
    $wf = $r['json']['data']['workflow'] ?? [];
    $remote = $wf['remote_identifications'] ?? null;
    $t->ok('snapshot meldt identificaties op afstand', is_array($remote));
    $t->eq('snapshot telt één afstandsidentificatie', count($remote ?? []), 1);
    $t->eq('snapshot noemt de geïdentificeerde', $remote[0]['full_name'] ?? null, 'Jansen, A.');

    // Na verhoging naar hoog risico is afstand niet meer vast te leggen, maar
    // de bestaande melding blijft als signaal staan (geen blokkade).
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $modeId, ['risk_class' => 'hoog']);
    $t->eq('risico naar hoog zetten', $r['httpCode'], 200);
    $r = saveIdentityVerification($admin, $modeId, ['identificationMode' => 'remote']);
    $t->status($r, 'identificatie op afstand bij hoog risico geweigerd', 400);
    $t->matches('afstandsblokkade genoemd', (string)($r['json']['error'] ?? ''), '/afstand/i');
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $modeId);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('bestaande afstandsmelding blijft staan', count($wf['remote_identifications'] ?? []), 1);
    $t->ok(
        'afstandsmelding blokkeert de goedkeuring niet',
        !preg_match('/afstand/i', json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE))
    );

    // Overname vereist een reden; een onbekende wijze wordt geweigerd.
    $r = saveIdentityVerification($admin, $modeId, ['identificationMode' => 'taken_over']);
    $t->status($r, 'overname zonder reden geweigerd', 400);
    $r = saveIdentityVerification($admin, $modeId, ['identificationMode' => 'taken_over', 'modeReason' => 'Identificatie door de huisbank overgenomen.']);
    $t->status($r, 'overname met reden opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=identity_verifications&dossier_id=' . $modeId);
    $t->eq('reden van overname bewaard', $r['json']['data'][0]['modeReason'] ?? null, 'Identificatie door de huisbank overgenomen.');
    $r = saveIdentityVerification($admin, $modeId, ['identificationMode' => 'per_telepathie']);
    $t->status($r, 'onbekende wijze geweigerd', 400);
    $r = saveIdentityVerification($admin, $modeId, ['identificationMode' => 'taken_over', 'modeReason' => str_repeat('r', 501)]);
    $t->status($r, 'te lange reden geweigerd', 400);


    $ctx->absorb(get_defined_vars());
}
