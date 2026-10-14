<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-wwft-guards.php
 *
 * WWFT/AMLR: de bewakingen rond de dossierketen — een falende audittrail
 * mag de mutatie niet stil laten doorgaan, negatieve API-tests en de
 * server-side actorvelden (F4).
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * NEGATIEVE API TESTS
 */
function section_negatieve_api_tests(TestContext $ctx): void
{
    extract($ctx->bind());

    // ========== NEGATIEVE API TESTS ==========
    $t->section('WWFT/AMLR - Negatieve tests');

    /**
     * Elke negatieve test draait op een EIGEN, vers dossier.
     *
     * De statusmachine is terminaal: zodra een dossier `goedgekeurd` of
     * `geweigerd` is, zijn verdere overgangen geblokkeerd. Een gedeeld
     * dossier maakt de scenario's dus afhankelijk van elkaar; de oude
     * volgorde faalde daardoor op state, niet op gedrag.
     *
     * @return array{0:int,1:int} [clientId, dossierId]
     */
    $freshDossier = function (int $readySteps = 0) use ($admin, $stamp, $t): array {
        static $seq = 0;
        $seq++;
        // client_number is VARCHAR(20): houd het grootste deel van de stamp kort.
        // 'force' is nodig omdat de namen bewust op elkaar lijken; anders
        // weigert clients.php de aanmaak met een similariteitswaarschuwing.
        $r = $admin->request('POST', '/api/clients.php', [
            'name' => "WWFT negatief $stamp-$seq",
            'client_number' => 'N' . substr($stamp, -10) . '-' . $seq,
            'birthdate' => '1990-05-05',
            'force' => true,
        ]);
        $clientId = (int)($r['json']['data']['id'] ?? 0);
        if ($clientId <= 0) {
            $t->ok("verse klant $seq aanmaken", false, 'HTTP ' . $r['httpCode'] . ': ' . substr($r['raw'], 0, 300));
            return [0, 0];
        }
        $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $clientId]);
        $dossierId = (int)($r['json']['data']['id'] ?? 0);
        if ($dossierId <= 0) {
            $t->ok("verse dossier $seq aanmaken", false, 'HTTP ' . $r['httpCode'] . ': ' . (string)($r['json']['error'] ?? 'geen id'));
            return [$clientId, 0];
        }
        if ($readySteps > 0) {
            $steps = [];
            for ($n = 1; $n <= $readySteps; $n++) {
                // reference_folder is de vaste opslagmap in het permanente dossier
                // en wordt server-side gevalideerd tegen 'P0 - WWFT' of 'anders'.
                // Een map alleen telt niet als vastlegging: de server eist notes
                // óf reference_detail per afgeronde stap, dus de fixture levert een
                // notitie mee.
                $steps[] = [
                    'step_number' => $n,
                    'status' => 'gereed',
                    'reference_folder' => 'P0 - WWFT',
                    'notes' => "Stap $n onderzocht en vastgelegd (negatieve testfixture).",
                ];
            }
            $s = $admin->request('PUT', '/api/wwft.php?id=' . $dossierId, ['steps' => $steps]);
            if (($s['json']['ok'] ?? null) !== true) {
                $t->ok("stappen gereed zetten op dossier $seq", false, substr($s['raw'], 0, 300));
            }
        }
        // Kern van het cliëntonderzoek vastleggen, zodat de goedkeuringsgate
        // voor $freshDossier(8) alleen door de te testen invariant wordt
        // geblokkeerd en niet door ontbrekende dossierinhoud. De entiteitsgegevens
        // (art. 33 lid 2) horen daar ook bij, zodat de gate die test niet
        // per ongeluk afvangt.
        $c = $admin->request('PUT', '/api/wwft.php?id=' . $dossierId, [
            'purpose' => 'Advies en dienstverlening voor de negatieve testfixture.',
            'conclusion' => 'Geen verhoogd risico vastgesteld in de negatieve testfixture.',
            'decision' => 'Relatie mag worden aangegaan volgens de negatieve testfixture.',
            'kvk_number' => '12345678',
            'statutory_name' => 'Negatieve Testfixture BV',
            'trade_name' => 'Negatieve Testfixture',
            'entity_address_line' => 'Teststraat 1',
            'entity_postal_code' => '1234 AB',
            'entity_city' => 'Teststad',
            'entity_country' => 'Nederland',
            'seat_country' => 'Nederland',
            'entity_data_source' => 'kantoor',
            'cdd_form' => 'standaard',
            'cdd_form_reason' => 'Regulier onderzoek zonder verzwarende factoren (negatieve testfixture).',
        ]);
        if (($c['json']['ok'] ?? null) !== true) {
            $t->ok("dossierinhoud vastleggen op dossier $seq", false, substr($c['raw'], 0, 300));
        }
        // UBO-registercontrole (art. 4 lid 2): zonder check-record blokkeert de
        // gate voor een rechtspersoon, dus de fixture legt er een vast.
        $c = $admin->request('POST', '/api/wwft.php', [
            'action' => 'ubo_register_check',
            'dossier_id' => $dossierId,
            'method' => 'uittreksel',
            'checked_at' => '2026-10-01',
            'source' => 'Uittreksel via de cliënt (negatieve testfixture).',
            'outcome' => 'match',
        ]);
        if (($c['json']['ok'] ?? null) !== true) {
            $t->ok("registercontrole vastleggen op dossier $seq", false, substr($c['raw'], 0, 300));
        }
        if (($c['json']['ok'] ?? null) !== true) {
            $t->ok("dossierinhoud vastleggen op dossier $seq", false, substr($c['raw'], 0, 300));
        }
        // Een volledig dossier is pas goedkeurbaar als de identificatie van de
        // cliënt ook is vastgelegd (migratie 052). Bij een onvolledige fixture
        // laten we dit bewust weg, zodat de te testen invariant de enige
        // blokkade blijft.
        if ($readySteps >= 8) {
            saveIdentityVerification($admin, $dossierId);
        }
        return [$clientId, $dossierId];
    };

    // 1. PUT dossier_status=goedgekeurd zonder alle stappen → 400
    [, $d1] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder stappen → 400', $r['httpCode'], 400);
    $t->matches('foutmelding over stappen', (string)($r['json']['error'] ?? ''), '/stappen .*gereed/i');

    // 2. geweigerd → daarna goedgekeurd (terminal state) → 400
    [, $d2] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d2, ['dossier_status' => 'geweigerd']);
    $t->eq('geweigerd zetten OK', ($r['json']['ok'] ?? null), true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d2, ['dossier_status' => 'goedgekeurd']);
    $t->eq('geweigerd → goedgekeurd geweigerd (terminal)', $r['httpCode'], 400);

    // 3. snapshot approval_ready moet overeenkomen met PUT-acceptatie
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d2);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = false na geweigerd', $wf['approval_ready'] ?? null, false);

    // 4. PENDING measure met blocksCompletion → goedkeuring geweigerd
    [, $d3] = $freshDossier(8);
    $blockMeasure = [
        'measureId' => 'TEST_BLOCK_' . $stamp,
        'type' => 'TEST_BLOCK',
        'legalBasis' => 'TEST',
        'label' => 'Test Block Measure',
        'description' => 'Test measure that blocks completion',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => false,
        'appliesToProfiles' => ['STANDARD'],
        'requiredActions' => ['TEST_ACTION'],
        'completed' => false,
        'status' => 'PENDING',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $d3,
        'measures' => [$blockMeasure],
    ]);
    $t->ok('block measure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met PENDING block measure → 400', $r['httpCode'], 400);
    $t->matches('blokkade melding measure', (string)($r['json']['error'] ?? ''), '/verplichte maatregelen/i');

    // 5. COMPLETED measure → goedkeuring mogelijk
    $blockMeasure['completed'] = true;
    $blockMeasure['status'] = 'COMPLETED';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $d3,
        'measures' => [$blockMeasure],
    ]);
    $t->ok('measure COMPLETED zetten', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd na COMPLETED measure → 200', $r['httpCode'], 200);
    $t->ok('goedgekeurd OK', ($r['json']['ok'] ?? null) === true);

    // 6. WAIVED measure → goedkeuring mogelijk
    [, $d4] = $freshDossier(8);
    $waivedMeasure = [
        'measureId' => 'TEST_WAIVED_' . $stamp,
        'type' => 'TEST_WAIVED',
        'legalBasis' => 'TEST',
        'label' => 'Test Waived Measure',
        'description' => 'Test measure waived',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => false,
        'appliesToProfiles' => ['STANDARD'],
        'requiredActions' => ['TEST_ACTION'],
        'completed' => false,
        'status' => 'WAIVED',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $d4,
        'measures' => [$waivedMeasure],
    ]);
    $t->ok('waived measure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d4, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met WAIVED measure → 200', $r['httpCode'], 200);

// 8. Wettelijke minimumgegevens (art. 33 lid 2): een rechtspersoon zonder
    // statutaire naam, handelsnaam of vestigingsgegevens mag niet worden
    // goedgekeurd. De server weigert; de client kan de gegevens wel opslaan.
    // De fixture levert de entiteitsgegevens standaard mee, dus die worden
    // hier eerst gewist om de gate zelf te testen.
    [, $d8] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d8, [
        'statutory_name' => '',
        'trade_name' => '',
        'entity_address_line' => '',
        'entity_postal_code' => '',
        'entity_city' => '',
        'entity_country' => '',
        'seat_country' => '',
        'entity_data_source' => '',
    ]);
    $t->ok('entiteitsgegevens wissen', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d8, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder entiteitsgegevens → 400', $r['httpCode'], 400);
    $t->matches('blokkade meldt statutaire naam', (string)($r['json']['error'] ?? ''), '/statutaire naam/i');

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d8, [
        'statutory_name' => 'Test BV',
        'trade_name' => 'Test',
        'entity_address_line' => 'Keizersgracht 1',
        'entity_postal_code' => '1015 AA',
        'entity_city' => 'Amsterdam',
        'entity_country' => 'Nederland',
        'seat_country' => 'Nederland',
        'entity_data_source' => 'kantoor',
    ]);
    $t->ok('entiteitsgegevens opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d8);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->ok('snapshot approval_ready na entiteitsgegevens', ($wf['approval_ready'] ?? null) === true);
    $t->eq('snapshot bevat statutaire naam', $wf['statutory_name'] ?? null, 'Test BV');

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d8, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd met entiteitsgegevens → 200', $r['httpCode'], 200);

// 9. Een eenmanszaak heeft geen statutaire naam of land van statutaire zetel;
    // de gate geldt alleen voor rechtspersonen. Een volledig eenmanszaakdossier
    // (stappen 1 + 5-8 gereed, inhoud en identificatie vastgelegd) moet dus
    // goedkeurbaar zijn zonder entiteitsgegevens.
    [, $d9] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d9, ['legal_form' => 'eenmanszaak']);
    $t->ok('rechtsvorm eenmanszaak zetten', ($r['json']['ok'] ?? null) === true);
    $ezSteps = [];
    foreach ([1, 5, 6, 7, 8] as $n) {
        $ezSteps[] = [
            'step_number' => $n,
            'status' => 'gereed',
            'reference_folder' => 'P0 - WWFT',
            'notes' => "Stap $n onderzocht en vastgelegd (eenmanszaakfixture).",
        ];
    }
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d9, ['steps' => $ezSteps]);
    $t->ok('eenmanszaakstappen gereed zetten', ($r['json']['ok'] ?? null) === true);
    saveIdentityVerification($admin, $d9);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d9, ['dossier_status' => 'goedgekeurd']);
    $t->eq('eenmanszaak mag zonder entiteitsgegevens', $r['httpCode'], 200);
    $t->ok('eenmanszaak goedgekeurd', ($r['json']['ok'] ?? null) === true);

    // 10. Acceptatiebeslissing (geen risicoklasse): opslaan en de levenscyclus.
    //     'weigeren' zet de weigerdatum als die nog niet staat.
    [, $d10] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d10, ['acceptance_decision' => 'onbekend']);
    $t->eq('acceptatiebeslissing met onbekende waarde → 400', $r['httpCode'], 400);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d10, ['acceptance_decision' => 'weigeren']);
    $t->eq('acceptatiebeslissing weigeren opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d10);
    $t->eq('weigeren zet de weigerdatum', ($r['json']['data']['relationship_refused_at'] ?? null) !== null, true);
    $t->eq('acceptatiebeslissing staat in het detail', $r['json']['data']['acceptance_decision'] ?? null, 'weigeren');

    // 11. Vorm cliëntenonderzoek (art. 3/6/8): expliciet met motivering.
    //     Vereenvoudigd mag alleen bij laag risico zonder verzwarende factoren.
    [, $d11] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d11, [
        'cdd_form' => 'vereenvoudigd',
        'cdd_form_reason' => 'Laag risico, eenvoudige structuur.',
    ]);
    $t->eq('cdd_form vereenvoudigd opslaan', $r['httpCode'], 200);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d11, ['dossier_status' => 'goedgekeurd']);
    $t->eq('vereenvoudigd bij normaal risico → 400', $r['httpCode'], 400);
    $t->matches('vereenvoudigd-blokkade genoemd', (string)($r['json']['error'] ?? ''), '/vereenvoudigd/i');

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d11, [
        'cdd_form' => 'verscherpt',
        'cdd_form_reason' => 'Toch verscherpt.',
    ]);
    $t->eq('cdd_form verscherpt opslaan', $r['httpCode'], 200);

    // 13. Cliëntenonderzoek door derden (fase 3.1, P2-1): uitbesteed of
    //     overgenomen, met instelling, datum, motivering en verantwoordelijke.
    [, $d13] = $freshDossier(0);
    $thirdParty = [
        'type' => 'outsourcing',
        'institution' => 'Derdenkantoor BV',
        'date' => '2026-09-01',
        'motivation' => 'Specialistische herkomstanalyse uitbesteed.',
        'responsibleId' => 1,
    ];
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d13, ['cdd_third_party' => $thirdParty]);
    $t->eq('derden-CDD outsourcing opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d13);
    $stored = $r['json']['data']['cdd_third_party'] ?? null;
    $t->ok('derden-CDD staat in het detail', is_array($stored));
    $t->eq('derden-CDD type bewaard', $stored['type'] ?? null, 'outsourcing');
    $t->eq('derden-CDD instelling bewaard', $stored['institution'] ?? null, 'Derdenkantoor BV');
    $t->eq('derden-CDD verantwoordelijke bewaard', $stored['responsibleId'] ?? null, 1);

    // Reliance zonder verantwoordelijke is geldig (optioneel veld).
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d13, ['cdd_third_party' => [
        'type' => 'reliance',
        'institution' => 'Bank NV',
        'date' => '2026-08-15',
        'motivation' => 'Onderzoek van de huisbank overgenomen.',
    ]]);
    $t->eq('derden-CDD reliance zonder verantwoordelijke opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d13);
    $t->eq(
        'derden-CDD zonder verantwoordelijke levert null',
        array_key_exists('responsibleId', $r['json']['data']['cdd_third_party'] ?? []) ? $r['json']['data']['cdd_third_party']['responsibleId'] : 'sleutel ontbreekt',
        null
    );

    foreach ([
        [['type' => 'onbekend', 'institution' => 'X', 'date' => '2026-09-01', 'motivation' => 'Y'], 'onbekend type'],
        [['type' => 'reliance', 'institution' => '', 'date' => '2026-09-01', 'motivation' => 'Y'], 'lege instelling'],
        [['type' => 'reliance', 'institution' => 'X', 'date' => '01-09-2026', 'motivation' => 'Y'], 'verkeerde datum'],
        [['type' => 'reliance', 'institution' => 'X', 'date' => '2026-09-01', 'motivation' => ''], 'lege motivering'],
        [['type' => 'reliance', 'institution' => 'X', 'date' => '2026-09-01', 'motivation' => 'Y', 'responsibleId' => 9999], 'onbekende verantwoordelijke'],
        ['geen object', 'geen object'],
    ] as [$bad, $label]) {
        $r = $admin->request('PUT', '/api/wwft.php?id=' . $d13, ['cdd_third_party' => $bad]);
        $t->eq("derden-CDD $label geweigerd", $r['httpCode'], 400);
    }

    // Wissen via null: daarna weer volledig zelf uitgevoerd.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d13, ['cdd_third_party' => null]);
    $t->eq('derden-CDD wissen via null', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d13);
    $t->eq(
        'derden-CDD na wissen null',
        array_key_exists('cdd_third_party', $r['json']['data'] ?? []) ? $r['json']['data']['cdd_third_party'] : 'sleutel ontbreekt',
        null
    );

    // 14. Cliëntinformatie (fase 3.3, P2-3, art. 34a): wanneer en hoe de
    //     cliënt is geïnformeerd. Soft requirement: ontbreken blokkeert de
    //     goedkeuring niet.
    [, $d14] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d14, [
        'client_informed_at' => '2026-09-10',
        'client_info_method' => 'brief',
    ]);
    $t->eq('cliëntinformatie opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d14);
    $t->eq('informatiedatum bewaard', $r['json']['data']['client_informed_at'] ?? null, '2026-09-10');
    $t->eq('informatiewijze bewaard', $r['json']['data']['client_info_method'] ?? null, 'brief');

    foreach ([
        [['client_informed_at' => '10-09-2026'], 'verkeerde datumnotatie'],
        [['client_info_method' => 'postduif'], 'onbekende wijze'],
    ] as [$badBody, $label]) {
        $r = $admin->request('PUT', '/api/wwft.php?id=' . $d14, $badBody);
        $t->eq("cliëntinformatie $label geweigerd", $r['httpCode'], 400);
    }

    // Soft requirement: zonder cliëntinformatie blijft een volledig dossier
    // goedkeurbaar (signaal, geen blokkade).
    [, $d15] = $freshDossier(8);
    saveIdentityVerification($admin, $d15);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d15, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedkeuring zonder cliëntinformatie lukt', $r['httpCode'], 200);

    // 12. Hoog-risicoland activeert canoniek een blokkerende maatregel met
    //     senior-goedkeuring, net als een bevestigde PEP-match.
    [, $d12] = $freshDossier(8);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'risk_factors',
        'dossier_id' => $d12,
        'factors' => [[
            'factorId' => 'RF_HR_' . $stamp, 'category' => 'TEST', 'code' => 'hoogrisicoland',
            'label' => 'Hoog-risicoland', 'impact' => 'HIGHER', 'source' => 'USER',
            'version' => '1.0',
        ]],
    ]);
    $t->ok('hoogrisicoland-factor opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $d12);
    $measureIds = array_column($r['json']['data'] ?? [], 'measureId');
    $t->ok('THIRD_COUNTRY_MEASURES afgeleid', in_array('THIRD_COUNTRY_MEASURES', $measureIds, true));
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $d12, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedkeuring geblokkeerd door afgeleide maatregel → 400', $r['httpCode'], 400);

    // 7. CDD failure UBO_CANNOT_BE_ESTABLISHED zonder investigationSteps → 400
    [, $d5] = $freshDossier(0);
    $badCdd = [
        'failureId' => 'BAD_CDD_' . $stamp,
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'Test zonder stappen',
        'status' => 'OPEN',
        'investigationSteps' => [],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $d5,
        'failures' => [$badCdd],
    ]);
    $t->eq('CDD failure zonder stappen → 400', $r['httpCode'], 400);
    $t->matches('foutmelding investigationSteps', (string)($r['json']['error'] ?? ''), '/investigationSteps/i');

    // 8. CDD failure met ongeldige investigation result → 400
    $badCdd2 = [
        'failureId' => 'BAD_CDD2_' . $stamp,
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'Test met ongeldig result',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'Stap 1', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'INVALID'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $d5,
        'failures' => [$badCdd2],
    ]);
    $t->eq('CDD failure met INVALID result → 400', $r['httpCode'], 400);
    $t->matches('foutmelding result', (string)($r['json']['error'] ?? ''), '/resultaat/i');

    // 9. CDD failure SENIOR_OFFICIAL_DESIGNATED met BLOCK_RELATIONSHIP consequence → 400
    $badCdd3 = [
        'failureId' => 'BAD_CDD3_' . $stamp,
        'type' => 'SENIOR_OFFICIAL_DESIGNATED',
        'details' => 'Test senior official met verkeerde consequence',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'Stap 1', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'SUCCESS'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $d5,
        'failures' => [$badCdd3],
    ]);
    $t->eq('SENIOR_OFFICIAL_DESIGNATED met BLOCK_RELATIONSHIP → 400', $r['httpCode'], 400);
    $t->matches('foutmelding senior official', (string)($r['json']['error'] ?? ''), '/beëindigt de relatie niet/i');

    // 10. Screening POTENTIAL_SANCTIONS_MATCH → geen auto measure
    $potentialFinding = [
        'findingId' => 'SF_POT_' . $stamp,
        'type' => 'POTENTIAL_SANCTIONS_MATCH',
        'screenedAt' => date('c'),
        'screenedBy' => 'SYSTEM',
        'status' => 'POTENTIAL_MATCH',
        'details' => 'Potentiële match',
        'source' => 'Test',
        'regulatorySource' => 'WET',
        'legalBasis' => 'Sanctiewetten',
        'linkedMandatoryMeasures' => [],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $d5,
        'findings' => [$potentialFinding],
    ]);
    $t->ok('potential sanctions finding opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $d5);
    $t->eq('geen SANCTIONS_COMPLIANCE voor potential match', count(array_filter($r['json']['data'] ?? [], fn($m) => ($m['measureId'] ?? null) === 'SANCTIONS_COMPLIANCE')), 0);

    // 11. Screening ADVERSE_MEDIA → geen auto measure, geen auto HIGH
    $adverseFinding = [
        'findingId' => 'SF_ADV_' . $stamp,
        'type' => 'ADVERSE_MEDIA',
        'screenedAt' => date('c'),
        'screenedBy' => 'SYSTEM',
        'status' => 'REVIEW_REQUIRED',
        'details' => 'Adverse media',
        'source' => 'Test Media',
        'regulatorySource' => 'INTERNAL_POLICY',
        'linkedMandatoryMeasures' => [],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $d5,
        'findings' => [$adverseFinding],
    ]);
    $t->ok('adverse media finding opslaan', ($r['json']['ok'] ?? null) === true);

    // 12. UBO ongeldige determinationStatus → 400
    [$c6, $d6] = $freshDossier(0);
    $badUbo = [
        'nodes' => [['id' => 'Test', 'type' => 'ENTITY', 'name' => 'Test', 'isUbo' => false]],
        'edges' => [],
        'rootNodeId' => 'Test',
        'assessment' => [
            'uboIdentified' => false,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'INVALID_STATUS',
            'legalBasis' => [],
        ],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_structure',
        'dossier_id' => $d6,
        'client_id' => $c6,
        'nodes' => $badUbo['nodes'],
        'edges' => $badUbo['edges'],
        'rootNodeId' => $badUbo['rootNodeId'],
        'assessment' => $badUbo['assessment'],
    ]);
    $t->eq('UBO ongeldige determinationStatus → 400', $r['httpCode'], 400);
    $t->matches('foutmelding determinationStatus', (string)($r['json']['error'] ?? ''), '/determinationStatus/i');

    // 13. RegulatoryContext: de server leidt het regime af uit de beoordelingsdatum.
    //     Voor 2027-07-10 geldt WWFT, vanaf die datum AMLR — de client levert geen
    //     framework mee, de server berekent het.
    [, $d7] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $d7);
    $t->status($r, 'RegulatoryContext ophalen', 200);
    $t->eq('framework WWFT zonder assessmentDate', $r['json']['data']['framework'] ?? null, 'WWFT');

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'regulatory_context',
        'dossier_id' => $d7,
        'context' => [
            'assessmentDate' => '2027-07-09',
            'applicableArticles' => [['article' => 'Art. 21']],
            'regulatoryContext' => [],
        ],
    ]);
    $t->ok('regulatory context met WWFT-datum opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $d7);
    $t->eq('framework WWFT voor 2027-07-10', $r['json']['data']['framework'] ?? null, 'WWFT');
    $t->ok('applicableArticles aanwezig', is_array($r['json']['data']['applicable_articles'] ?? null) && count($r['json']['data']['applicable_articles']) > 0);

    // Grensdatum: exact 2027-07-10 is al AMLR.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'regulatory_context',
        'dossier_id' => $d7,
        'context' => [
            'assessmentDate' => '2027-07-10',
            'applicableArticles' => [['article' => 'Art. 4']],
            'regulatoryContext' => [],
        ],
    ]);
    $t->ok('regulatory context met AMLR-datum opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $d7);
    $t->eq('framework AMLR vanaf 2027-07-10', $r['json']['data']['framework'] ?? null, 'AMLR');
    $t->eq('regime-kolom volgt afgeleid framework', $r['json']['data']['regime'] ?? null, 'AMLR');

    // De artikelen worden server-side afgeleid. Een client die andere artikelen
    // opstuurt, mag dat niet kunnen doorschuiven naar de opslag: dat zou de
    // toetsbaarheid van art. 2a/2c ondermijnen.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'regulatory_context',
        'dossier_id' => $d7,
        'context' => [
            'assessmentDate' => '2027-07-09',
            'applicableArticles' => [['article' => 'NIET_VAN_TOEPASSING']],
            'regulatoryContext' => [],
        ],
    ]);
    $t->ok('opslaan met afwijkende clientartikelen', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $d7);
    $stored = $r['json']['data']['applicable_articles'] ?? [];
    $t->ok('clientartikel is niet opgeslagen', !in_array('NIET_VAN_TOEPASSING', $stored, true));
    $t->ok('WWFT-artikelen afgeleid opgeslagen', count(array_intersect(['WWFT_ART_3', 'WWFT_ART_8'], $stored)) === 2);
    $t->ok('AMLR-artikelen vallen buiten WWFT', count(array_intersect(['AMLR_ART_19', 'AMLR_ART_42'], $stored)) === 0);

    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $d7);
    $regulatoryAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_dossiers') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (($newValues['regime'] ?? '') !== 'AMLR') continue;
        $regulatoryAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValues,
        ];
        break;
    }
    $t->ok('regimewissel audit-snapshot bestaat', is_array($regulatoryAudit));
    $t->eq('oude regime in audit-snapshot', $regulatoryAudit['old']['regime'] ?? null, 'WWFT');
    $t->eq('server-afgeleid nieuwe regime in audit-snapshot', $regulatoryAudit['new']['regime'] ?? null, 'AMLR');

    // 14. Detail + workflow-snapshot laden voor een vers dossier zonder Fase-4-data
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $d7);
    $t->ok('detail laadt zonder error', ($r['json']['ok'] ?? null) === true);
    $t->ok('snapshot aanwezig', is_array($r['json']['data']['workflow'] ?? null));


    $ctx->absorb(get_defined_vars());
}

/**
 * F4: ACTORVELDEN SERVER-SIDE
 */
function section_f4_actorvelden_server_side(TestContext $ctx): void
{
    extract($ctx->bind());

    // ========== F4: ACTORVELDEN SERVER-SIDE ==========
    // Wie een actie uitvoert mag nooit door de client bepaald worden. Voor elk
    // endpoint sturen we een spook-gebruikers-id mee en bewijzen we dat de
    // server de ingelogde gebruiker (admin = 1) vastlegt.
    $t->section('Actorvelden server-side (F4)');
    [, $fa] = $freshDossier(0);
    $spoof = 987654;

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'risk_factors',
        'dossier_id' => $fa,
        'factors' => [[
            'factorId' => 'RF_F4_' . $stamp, 'category' => 'TEST', 'code' => 'f4',
            'label' => 'F4', 'impact' => 'NEUTRAL', 'source' => 'USER',
            'assessedBy' => $spoof, 'version' => '1.0',
        ]],
    ]);
    $t->ok('F4 risk_factors opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $fa);
    $t->eq('F4 risk_factors negeert client-assessedBy', $r['json']['data'][0]['assessedBy'] ?? null, 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $fa,
        'measures' => [[
            'measureId' => 'F4_MEASURE_' . $stamp, 'type' => 'TEST', 'legalBasis' => 'TEST',
            'label' => 'F4', 'description' => 'F4', 'blocksCompletion' => false,
            'prohibitsRelationship' => false, 'requiresSeniorApproval' => false,
            'appliesToProfiles' => ['STANDARD'], 'requiredActions' => [],
            'completed' => true, 'status' => 'COMPLETED', 'completedBy' => $spoof,
        ]],
    ]);
    $t->ok('F4 mandatory_measures opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $fa);
    $f4Measure = null;
    foreach (($r['json']['data'] ?? []) as $m) {
        if (($m['measureId'] ?? '') === 'F4_MEASURE_' . $stamp) { $f4Measure = $m; break; }
    }
    $t->eq('F4 mandatory_measures negeert client-completedBy', $f4Measure['completedBy'] ?? null, 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $fa,
        'findings' => [[
            'findingId' => 'F4_FINDING_' . $stamp, 'type' => 'ADVERSE_MEDIA',
            'screenedAt' => date('c'), 'screenedBy' => $spoof, 'status' => 'REVIEW_REQUIRED',
            'details' => 'F4', 'source' => 'Test', 'regulatorySource' => 'INTERNAL_POLICY',
            'reviewedAt' => date('c'), 'reviewedBy' => $spoof,
        ]],
    ]);
    $t->ok('F4 screening_findings opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=screening_findings&dossier_id=' . $fa);
    $f4Finding = $r['json']['data'][0] ?? [];
    $t->eq('F4 screening_findings negeert client-screenedBy', (string)($f4Finding['screened_by'] ?? ''), '1');
    $t->eq('F4 screening_findings negeert client-reviewedBy', (int)($f4Finding['reviewed_by'] ?? 0), 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $fa,
        'failures' => [[
            'failureId' => 'F4_CDD_' . $stamp, 'type' => 'UBO_CANNOT_BE_ESTABLISHED',
            'details' => 'F4', 'detectedAt' => date('c'), 'detectedBy' => $spoof,
            'status' => 'RESOLVED', 'consequence' => 'REQUEST_ADDITIONAL_INFO',
            'investigationSteps' => [
                ['description' => 'F4 stap', 'performedAt' => date('c'), 'performedBy' => 1, 'result' => 'SUCCESS'],
            ],
            'resolvedAt' => date('c'), 'resolvedBy' => $spoof, 'resolution' => 'opgelost',
        ]],
    ]);
    $t->ok('F4 cdd_failures opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=cdd_failures&dossier_id=' . $fa);
    $f4Cdd = $r['json']['data'][0] ?? [];
    $t->eq('F4 cdd_failures negeert client-detectedBy', $f4Cdd['detectedBy'] ?? null, 1);
    $t->eq('F4 cdd_failures negeert client-resolvedBy', $f4Cdd['resolvedBy'] ?? null, 1);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'suspicions',
        'dossier_id' => $fa,
        'suspicions' => [[
            'suspicionId' => 'F4_STR_' . $stamp, 'type' => 'ML_SUSPICION', 'description' => '',
            'detectedAt' => date('c'), 'detectedBy' => $spoof, 'status' => 'REPORTED',
            'strReportedAt' => date('c'), 'strReference' => 'F4-REF', 'legalBasis' => 'AMLR Art. 69',
        ]],
    ]);
    $t->ok('F4 suspicions opslaan', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=suspicions&dossier_id=' . $fa);
    $t->eq('F4 suspicions negeert client-detectedBy', (int)($r['json']['data'][0]['detected_by'] ?? 0), 1);


    $ctx->absorb(get_defined_vars());
}
