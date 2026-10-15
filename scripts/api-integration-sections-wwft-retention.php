<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-wwft-retention.php
 *
 * WWFT/AMLR: de bewaartermijn (F7).
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Bewaartermijn (F7)
 */
function section_bewaartermijn_f7(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Bewaartermijn (F7) ----------

    $t->section('Bewaartermijn (F7)');

    // De termijn is een kantoorbrede instelling; het overzicht is beheerder-only
    // omdat het kantoorbrede dossierdata toont.
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 office_compliance levert retentionYears', $r['json']['data']['retentionYears'] ?? null, 5);

    // De grenzen reizen mee zodat de UI ze niet hoeft te dupliceren.
    $t->eq('F7 office_compliance levert retentionYearsMin', $r['json']['data']['retentionYearsMin'] ?? null, 1);
    $t->eq('F7 office_compliance levert retentionYearsMax', $r['json']['data']['retentionYearsMax'] ?? null, 50);

    // Alleen de beheerder schrijft; de server blijft de enige die afdwingt.
    $t->status(
        $f5Worker->request('POST', '/api/wwft.php', [
            'action' => 'office_compliance',
            'retentionYears' => 9,
        ]),
        'F7 medewerker mag office_compliance niet schrijven -> 403',
        403
    );

    $t->status(
        $f5Worker->request('GET', '/api/wwft.php?action=retention_overview'),
        'F7 medewerker mag retention_overview niet lezen -> 403',
        403
    );
    $t->status(
        $admin->request('GET', '/api/wwft.php?action=retention_overview'),
        'F7 beheerder mag retention_overview lezen',
        200
    );

    // Zonder levenscyclusdatum is de bewaartermijn nog niet gestart: de relatie
    // bestaat immers nog. De dossierstatus zegt hier niets over.
    [, $f7d1] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d1);
    $ret = $r['json']['data']['workflow']['retention'] ?? null;
    $t->ok('F7 snapshot bevat retention', is_array($ret));
    $t->eq('F7 snapshot retention.policy_years = 5', $ret['policy_years'] ?? null, 5);
    $t->eq('F7 zonder einddatum: eligible = false', $ret['eligible'] ?? null, false);
    $t->eq('F7 zonder einddatum: retention_until = null', array_key_exists('retention_until', $ret) ? $ret['retention_until'] : 'ontbreekt', null);
    $t->eq('F7 zonder einddatum: base_date = null', array_key_exists('base_date', $ret) ? $ret['base_date'] : 'ontbreekt', null);
    $t->eq('F7 zonder einddatum: overdue = false', $ret['overdue'] ?? null, false);
    $t->eq('F7 zonder einddatum: days_remaining = null', array_key_exists('days_remaining', $ret) ? $ret['days_remaining'] : 'ontbreekt', null);

    // Beëindigde relatie: termijn = einddatum + termijnjaren, en verstreken.
    [, $f7d2] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f7d2, ['relationship_ended_at' => '2015-06-15']);
    $t->eq('F7 relationship_ended_at opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d2);
    $ret = $r['json']['data']['workflow']['retention'] ?? [];
    $t->eq('F7 einddatum: eligible = true', $ret['eligible'] ?? null, true);
    $t->eq('F7 einddatum: basis = relationship_ended_at', $ret['basis'] ?? null, 'relationship_ended_at');
    $t->eq('F7 einddatum: base_date', $ret['base_date'] ?? null, '2015-06-15');
    $t->eq('F7 einddatum: retention_until = einddatum + 5 jaar', $ret['retention_until'] ?? null, '2020-06-15');
    $t->eq('F7 einddatum 2015: overdue = true', $ret['overdue'] ?? null, true);
    $t->ok('F7 einddatum 2015: days_remaining is negatief', ($ret['days_remaining'] ?? 0) < 0);

    // Geweigerde relatie als basis, met een toekomstige datum zodat de
    // verwachting niet van de klokdatum van de testafloop afhangt.
    [, $f7d3] = $freshDossier(0);
    $f7Base = date('Y-m-d', strtotime('+2 years'));
    $f7ExpectedUntil = date('Y-m-d', strtotime('+7 years'));
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f7d3, ['relationship_refused_at' => $f7Base]);
    $t->eq('F7 relationship_refused_at opslaan', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d3);
    $ret = $r['json']['data']['workflow']['retention'] ?? [];
    $t->eq('F7 weigering: basis = relationship_refused_at', $ret['basis'] ?? null, 'relationship_refused_at');
    $t->eq('F7 weigering: retention_until = weigering + 5 jaar', $ret['retention_until'] ?? null, $f7ExpectedUntil);
    $t->eq('F7 weigering: overdue = false', $ret['overdue'] ?? null, false);
    $t->ok('F7 weigering: days_remaining positief', ($ret['days_remaining'] ?? -1) > 0);

    // Overzicht: dezelfde berekening, dossierbreed, met de verstreekte termijn
    // vooraan. Read-only: er wordt niets verwijderd.
    $r = $admin->request('GET', '/api/wwft.php?action=retention_overview');
    $overview = $r['json']['data'] ?? [];
    $t->eq('F7 overview policy_years', $overview['policy_years'] ?? null, 5);
    $t->ok('F7 overview bevat een dossierlijst', is_array($overview['dossiers'] ?? null));
    $t->eq('F7 overview total komt overeen met de lijst', count($overview['dossiers'] ?? []), (int)($overview['total'] ?? -1));
    $rows = [];
    foreach (($overview['dossiers'] ?? []) as $row) {
        $rows[(int)$row['dossier_id']] = $row;
    }
    $t->eq('F7 overview: verstreekte dossier in de lijst', $rows[$f7d2]['overdue'] ?? null, true);
    $t->eq('F7 overview: retention_until per dossier', $rows[$f7d2]['retention_until'] ?? null, '2020-06-15');
    $t->eq('F7 overview: weigering niet overdue', $rows[$f7d3]['overdue'] ?? null, false);
    $t->eq('F7 overview: dossier zonder einddatum niet eligible', $rows[$f7d1]['eligible'] ?? null, false);
    $t->eq('F7 overview: dossier zonder einddatum heeft geen termijn', array_key_exists('retention_until', $rows[$f7d1] ?? []) ? $rows[$f7d1]['retention_until'] : 'ontbreekt', null);
    $t->ok('F7 overview: minstens één verstreekte termijn', ($overview['overdue'] ?? 0) >= 1);
    $t->eq('F7 overview zet verstreekte termijnen vooraan', $overview['dossiers'][0]['overdue'] ?? null, true);

    // Het overziet verwijdert niets: het dossier met de verstreken termijn
    // bestaat nog, inclusief de vastgelegde einddatum.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d2);
    $t->eq('F7 dossier met verstreken termijn bestaat nog', $r['httpCode'], 200);
    $t->eq('F7 einddatum blijft staan na het raadplegen van het overzicht', $r['json']['data']['relationship_ended_at'] ?? null, '2015-06-15');

    // De termijn is instelbaar en geldt voor alle dossiers.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => true,
        'defaultReviewerId' => null,
        'retentionYears' => 7,
    ]);
    $t->eq('F7 retentionYears opslaan lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 opgeslagen retentionYears = 7', $r['json']['data']['retentionYears'] ?? null, 7);
    $t->eq('F7 opslaan bewaart de tweede-review-instelling', $r['json']['data']['requireSecondReviewForHigh'] ?? null, true);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $f7d2);
    $t->eq(
        'F7 termijn volgt de instelling (7 jaar)',
        $r['json']['data']['workflow']['retention']['retention_until'] ?? null,
        '2022-06-15'
    );
    $r = $admin->request('GET', '/api/wwft.php?action=retention_overview');
    $t->eq('F7 overview volgt de instelling', $r['json']['data']['policy_years'] ?? null, 7);

    // Ongeldige termijnen worden geweigerd en laten de instelling ongemoeid.
    foreach ([0, 51, 'abc', 5.5] as $bad) {
        $r = $admin->request('POST', '/api/wwft.php', [
            'action' => 'office_compliance',
            'requireSecondReviewForHigh' => true,
            'retentionYears' => $bad,
        ]);
        $t->eq('F7 retentionYears ' . var_export($bad, true) . ' geweigerd', $r['httpCode'], 400);
    }
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 instelling blijft 7 na geweigerde waarden', $r['json']['data']['retentionYears'] ?? null, 7);

    // Alleen beheerder bepaalt de termijn.
    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'retentionYears' => 9,
    ]);
    $t->status($r, 'F7 medewerker mag de bewaartermijn niet wijzigen -> 403', 403);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 termijn ongewijzigd na geweigerde wijziging', $r['json']['data']['retentionYears'] ?? null, 7);

    // Terugzetten zodat de suite idempotent blijft.
    $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'defaultReviewerId' => null,
        'retentionYears' => 5,
    ]);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 instelling teruggezet op 5 jaar', $r['json']['data']['retentionYears'] ?? null, 5);

    // Verwijzing naar het vastgestelde bewaarbeleid (fase 2.3): vrije tekst,
    // leeg wist. Reist mee in het overzicht als context bij een purge.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'retentionYears' => 5,
        'retentionPolicyReference' => 'TEST-BELEID v1',
    ]);
    $t->status($r, 'F7 retentionPolicyReference opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq('F7 retentionPolicyReference terug te lezen', $r['json']['data']['retentionPolicyReference'] ?? null, 'TEST-BELEID v1');
    $r = $admin->request('GET', '/api/wwft.php?action=retention_overview');
    $t->eq('F7 overview levert de beleidsverwijzing', $r['json']['data']['policy_reference'] ?? null, 'TEST-BELEID v1');
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'retentionYears' => 5,
        'retentionPolicyReference' => str_repeat('x', 201),
    ]);
    $t->status($r, 'F7 te lange beleidsverwijzing geweigerd', 400);
    $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'retentionYears' => 5,
        'retentionPolicyReference' => '',
    ]);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $t->eq(
        'F7 lege beleidsverwijzing wist de verwijzing',
        array_key_exists('retentionPolicyReference', $r['json']['data'] ?? []) ? $r['json']['data']['retentionPolicyReference'] : 'sleutel ontbreekt',
        null
    );

    // Kantoor-governance (fase 4): bestuur, functies, meldpunt en
    // sanctiescreening als geneste objecten; alles optioneel, geen gate.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => false,
        'retentionYears' => 5,
        'dailyPolicymaker' => ['name' => 'Marco Steegh', 'position' => 'directeur', 'since' => '2020-01-01'],
        'complianceOfficer' => ['name' => 'Marco Steegh', 'timeAvailable' => '4 uur per week', 'authority' => 'inzage in alle dossiers'],
        'auditFunction' => ['auditor' => 'Extern Kantoor', 'lastReviewAt' => '2026-03-01', 'nextReviewAt' => '2027-03-01', 'reportReference' => 'RAP-2026-1'],
        'whistleblowing' => ['contact' => 'Vertrouwenspersoon', 'procedureRef' => 'Handboek p. 12'],
        'sanctionsScreening' => ['lastScreenedAt' => '2026-09-01', 'scope' => 'alle relaties', 'result' => 'geen hits'],
    ]);
    $t->status($r, 'F7 governance opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=office_compliance');
    $gov = $r['json']['data'] ?? [];
    $t->eq('F7 beleidsbepaler bewaard', $gov['dailyPolicymaker']['name'] ?? null, 'Marco Steegh');
    $t->eq('F7 compliance-tijd bewaard', $gov['complianceOfficer']['timeAvailable'] ?? null, '4 uur per week');
    $t->eq('F7 controleur bewaard', $gov['auditFunction']['auditor'] ?? null, 'Extern Kantoor');
    $t->eq('F7 meldpunt bewaard', $gov['whistleblowing']['contact'] ?? null, 'Vertrouwenspersoon');
    $t->eq('F7 screeningdatum bewaard', $gov['sanctionsScreening']['lastScreenedAt'] ?? null, '2026-09-01');

    // Grenzen: verkeerde datum en te lange naam worden geweigerd.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'dailyPolicymaker' => ['name' => 'X', 'since' => '01-01-2020'],
    ]);
    $t->status($r, 'F7 verkeerde governance-datum geweigerd', 400);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'complianceOfficer' => ['name' => str_repeat('n', 101)],
    ]);
    $t->status($r, 'F7 te lange governance-naam geweigerd', 400);
    $t->status(
        $f5Worker->request('POST', '/api/wwft.php', ['action' => 'office_compliance', 'retentionYears' => 5]),
        'F7 medewerker mag governance niet schrijven -> 403',
        403
    );

    // Medewerkerscompliance: opleiding, doorlichting en VOG per medewerker.
    // De F5-medewerker wordt elders weer verwijderd; de beheerder zelf is een
    // blijvende rij om op te schrijven en terug te lezen.
    $me = $admin->request('GET', '/api/me.php');
    $staffUserId = (int)($me['json']['user']['id'] ?? 0);
    $t->ok('F7 eigen id bekend', $staffUserId > 0);
    $r = $admin->request('GET', '/api/wwft.php?action=staff_compliance');
    $t->status($r, 'F7 staff_compliance ophalen', 200);
    $staffRows = $r['json']['data']['rows'] ?? null;
    $t->ok('F7 staff_compliance levert rijen', is_array($staffRows) && count($staffRows) >= 2);
    $t->status(
        $f5Worker->request('GET', '/api/wwft.php?action=staff_compliance'),
        'F7 medewerker mag staff_compliance niet lezen -> 403',
        403
    );
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'staff_compliance',
        'rows' => [[
            'userId' => $staffUserId,
            'trainingTopic' => 'Wwft-herkenning ongebruikelijke transacties',
            'trainingAt' => '2026-09-15',
            'screenedAt' => '2026-01-10',
            'screeningResult' => 'geen bijzonderheden',
            'vogValidUntil' => '2029-01-10',
        ]],
    ]);
    $t->status($r, 'F7 staff_compliance opslaan', 200);
    $t->eq('F7 één rij opgeslagen', $r['json']['data']['saved'] ?? null, 1);
    $r = $admin->request('GET', '/api/wwft.php?action=staff_compliance');
    $savedRow = null;
    foreach (($r['json']['data']['rows'] ?? []) as $row) {
        if ((int)($row['userId'] ?? 0) === $staffUserId) $savedRow = $row;
    }
    $t->eq('F7 opleiding bewaard', $savedRow['trainingTopic'] ?? null, 'Wwft-herkenning ongebruikelijke transacties');
    $t->eq('F7 VOG-datum bewaard', $savedRow['vogValidUntil'] ?? null, '2029-01-10');

    // Grenzen: onbekende gebruiker, geen lijst, verkeerde datum.
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'staff_compliance', 'rows' => [['userId' => 999999999]]]);
    $t->status($r, 'F7 staff onbekende gebruiker geweigerd', 400);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'staff_compliance', 'rows' => 'geen lijst']);
    $t->status($r, 'F7 staff zonder lijst geweigerd', 400);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'staff_compliance', 'rows' => [['userId' => $staffUserId, 'trainingAt' => '15-09-2026']]]);
    $t->status($r, 'F7 staff verkeerde datum geweigerd', 400);
    $t->status(
        $f5Worker->request('POST', '/api/wwft.php', ['action' => 'staff_compliance', 'rows' => []]),
        'F7 medewerker mag staff niet schrijven -> 403',
        403
    );

    // Gecontroleerd wissen (fase 2.3, P1-3): alleen beheerder, alleen na een
    // verstreken termijn, standaard dry-run.
    $t->status(
        $f5Worker->request('POST', '/api/wwft.php', ['action' => 'retention_purge', 'dossier_id' => $f7d2]),
        'F7 medewerker mag niet purgen -> 403',
        403
    );
    $t->status(
        $admin->request('POST', '/api/wwft.php', ['action' => 'retention_purge', 'dossier_id' => 999999999]),
        'F7 purge van onbekend dossier -> 404',
        404
    );
    $t->status(
        $admin->request('POST', '/api/wwft.php', ['action' => 'retention_purge', 'dossier_id' => $f7d1]),
        'F7 purge zonder einddatum geweigerd',
        400
    );
    $t->status(
        $admin->request('POST', '/api/wwft.php', ['action' => 'retention_purge', 'dossier_id' => $f7d3]),
        'F7 purge voor het verstrijken van de termijn geweigerd',
        400
    );

    // Fixture met persoons- en inhoudsgegevens op een dossier met verstreken
    // termijn (einddatum 2015 + 5 jaar = 2020-06-15).
    [, $purgeDossier] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $purgeDossier, [
        'relationship_ended_at' => '2015-06-15',
        'kvk_number' => '12345678',
        'statutory_name' => 'Purge Test BV',
        'purpose' => 'Testdoel dat moet verdwijnen',
        'conclusion' => 'Testconclusie die moet verdwijnen',
    ]);
    $t->status($r, 'F7 purge-fixture: dossiervelden vastleggen', 200);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'identity_verifications',
        'dossier_id' => $purgeDossier,
        'persons' => [[
            'role' => 'CLIENT',
            'fullName' => 'Purge Persoon',
            'documentType' => 'PASSPORT',
            'documentNumber' => 'PP1234567',
            'documentValidUntil' => '2030-01-01',
            'identifiedAt' => '2020-01-01',
        ]],
    ]);
    $t->status($r, 'F7 purge-fixture: persoon vastleggen', 200);
    $purgeSuspicionId = 'PURGE_' . $stamp;
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'suspicions',
        'dossier_id' => $purgeDossier,
        'suspicions' => [[
            'suspicionId' => $purgeSuspicionId,
            'type' => 'ML_SUSPICION',
            'description' => 'Te wissen meldingsinhoud',
            'status' => 'REPORTED',
            'strReference' => 'PURGE-REF-1',
        ]],
    ]);
    $t->status($r, 'F7 purge-fixture: verdenking vastleggen', 200);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'monitoring_signals',
        'dossier_id' => $purgeDossier,
        'type' => 'testsignaal',
        'description' => 'Te wissen signaal',
    ]);
    $t->status($r, 'F7 purge-fixture: signaal vastleggen', 200);

    // Droge run: preview met aantallen, zonder iets te wijzigen of te loggen.
    $purgeCount = static function (string $table) use ($integrationPdo, $purgeDossier): int {
        return (int)$integrationPdo->query("SELECT COUNT(*) FROM `$table` WHERE dossier_id = $purgeDossier")->fetchColumn();
    };
    $t->ok('F7 fixture: persoon staat klaar', $purgeCount('wwft_identity_verifications') === 1);
    $t->ok('F7 fixture: signaal staat klaar', $purgeCount('wwft_monitoring_signals') === 1);
    $logCountBefore = (int)$integrationPdo->query('SELECT COUNT(*) FROM wwft_purge_log')->fetchColumn();
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'retention_purge', 'dossier_id' => $purgeDossier, 'dry_run' => true]);
    $t->status($r, 'F7 purge dry-run lukt', 200);
    $preview = $r['json']['data'] ?? [];
    $t->eq('F7 dry-run verwijdert niets (flag)', $preview['purged'] ?? null, false);
    $scope = $preview['scope'] ?? [];
    $t->eq('F7 dry-run noemt de termijn', $scope['retention_until'] ?? null, '2020-06-15');
    $t->eq('F7 dry-run telt de persoon', $scope['tables']['wwft_identity_verifications'] ?? null, 1);
    $t->eq('F7 dry-run telt het signaal', $scope['tables']['wwft_monitoring_signals'] ?? null, 1);
    $t->eq('F7 dry-run telt de te anonimiseren verdenking', $scope['suspicions_anonymized'] ?? null, 1);
    $t->ok('F7 dry-run laat de persoon staan', $purgeCount('wwft_identity_verifications') === 1);
    $t->eq(
        'F7 dry-run schrijft geen logrij',
        (int)$integrationPdo->query('SELECT COUNT(*) FROM wwft_purge_log')->fetchColumn(),
        $logCountBefore
    );

    // Zonder expliciete bevestiging en met een verouderde termijn weigert de
    // server: nooit wissen op basis van een oude preview.
    $t->status(
        $admin->request('POST', '/api/wwft.php', ['action' => 'retention_purge', 'dossier_id' => $purgeDossier, 'dry_run' => false]),
        'F7 purge zonder confirm geweigerd',
        400
    );
    $t->status(
        $admin->request('POST', '/api/wwft.php', [
            'action' => 'retention_purge',
            'dossier_id' => $purgeDossier,
            'dry_run' => false,
            'confirm' => true,
            'retention_until' => '2000-01-01',
        ]),
        'F7 purge met verouderde termijn geweigerd',
        400
    );
    $t->ok('F7 geweigerde purge laat de persoon staan', $purgeCount('wwft_identity_verifications') === 1);

    // Echte purge met bevestiging op de actuele preview.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'retention_purge',
        'dossier_id' => $purgeDossier,
        'dry_run' => false,
        'confirm' => true,
        'retention_until' => '2020-06-15',
    ]);
    $t->status($r, 'F7 purge met bevestiging lukt', 200);
    $t->eq('F7 purge rapporteert purged', $r['json']['data']['purged'] ?? null, true);
    $purgeId = (int)($r['json']['data']['purge_id'] ?? 0);
    $t->ok('F7 purge levert een log-id', $purgeId > 0);

    // Persoons- en inhoudsgegevens zijn weg; compliance-metadata blijft staan.
    $t->eq('F7 purge wist personen', $purgeCount('wwft_identity_verifications'), 0);
    $t->eq('F7 purge wist signalen', $purgeCount('wwft_monitoring_signals'), 0);
    $purged = $integrationPdo->query("SELECT kvk_number, statutory_name, purpose, conclusion, relationship_ended_at, risk_class, dossier_status FROM wwft_dossiers WHERE id = $purgeDossier")->fetch();
    foreach (['kvk_number', 'statutory_name', 'purpose', 'conclusion'] as $cleared) {
        $t->eq(
            "F7 purge wist dossierveld $cleared",
            array_key_exists($cleared, $purged) ? $purged[$cleared] : 'kolom ontbreekt',
            null
        );
    }
    $t->eq('F7 purge bewaart de einddatum (termijnbasis)', $purged['relationship_ended_at'] ?? null, '2015-06-15');
    $t->ok('F7 purge bewaart de risicoklasse', ($purged['risk_class'] ?? null) !== null);
    $purgedSuspicion = $integrationPdo->query("SELECT suspicion_id, description, str_reference, status FROM wwft_suspicions WHERE dossier_id = $purgeDossier")->fetch();
    // De beschrijving is NOT NULL en wordt daarom leeggemaakt, niet op NULL
    // gezet; de melding met referenties blijft bewaard.
    $t->eq('F7 purge anonimiseert de meldingsinhoud', $purgedSuspicion['description'] ?? 'rij verdwenen', '');
    $t->eq('F7 purge bewaart de meldreferentie', $purgedSuspicion['str_reference'] ?? null, 'PURGE-REF-1');
    $t->ok(
        'F7 audit trail blijft intact',
        (int)$integrationPdo->query("SELECT COUNT(*) FROM wwft_audit_trail WHERE dossier_id = $purgeDossier")->fetchColumn() > 0
    );

    // Het purge-logboek legt de uitvoering vast met aantallen, nooit inhoud.
    $log = $integrationPdo->query("SELECT dossier_id, purged_by, scope_json, result FROM wwft_purge_log WHERE id = $purgeId")->fetch();
    $t->eq('F7 purge-log bewaart het dossier', (int)($log['dossier_id'] ?? 0), $purgeDossier);
    $t->eq('F7 purge-log resultaat completed', $log['result'] ?? null, 'completed');
    $t->ok('F7 purge-log bewaart de uitvoerder', ((int)($log['purged_by'] ?? 0)) > 0);
    $loggedScope = json_decode((string)($log['scope_json'] ?? ''), true);
    $t->ok('F7 purge-log bevat de scope', is_array($loggedScope) && ($loggedScope['retention_until'] ?? null) === '2020-06-15');

    // Idempotent: opnieuw purgen lukt en vindt niets meer te wissen.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'retention_purge',
        'dossier_id' => $purgeDossier,
        'dry_run' => false,
        'confirm' => true,
        'retention_until' => '2020-06-15',
    ]);
    $t->status($r, 'F7 herhaalde purge lukt (idempotent)', 200);
    $t->eq(
        'F7 herhaalde purge vindt geen personen meer',
        $r['json']['data']['scope']['tables']['wwft_identity_verifications'] ?? null,
        0
    );

    // KRA + risicobeleid (art. 2b/2c): versies worden toegevoegd, niet vervangen.
    $r = $admin->request('GET', '/api/wwft.php?action=office_documents');
    $t->status($r, 'F7 office_documents ophalen', 200);
    $t->ok('F7 office_documents levert een lijst', is_array($r['json']['data']['documents'] ?? null));

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_documents',
        'doc_type' => 'risk_assessment',
        'version' => 'TEST-1',
        'title' => 'Test-KRA',
    ]);
    $t->status($r, 'F7 KRA-versie vastleggen', 200);
    $t->ok('F7 KRA-versie krijgt een id', ($r['json']['data']['id'] ?? 0) > 0);

    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'office_documents',
        'doc_type' => 'policy',
        'version' => 'TEST-1',
        'title' => 'Test-beleid',
    ]);
    $t->status($r, 'F7 medewerker mag geen kantoordocument vastleggen -> 403', 403);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_documents',
        'doc_type' => 'onbekend',
        'version' => 'TEST-X',
        'title' => 'Test',
    ]);
    $t->status($r, 'F7 onbekend doc_type geweigerd', 400);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'office_documents',
        'doc_type' => 'policy',
        'version' => '',
        'title' => 'Test',
    ]);
    $t->status($r, 'F7 versie zonder nummer geweigerd', 400);

    $r = $admin->request('GET', '/api/wwft.php?action=office_documents');
    $docs = $r['json']['data']['documents'] ?? [];
    // De tabel is append-only, dus bij herhaalde runs staan er meerdere
    // TEST-1 records. De nieuwste (hoogste id) is de actuele.
    $kra = null;
    foreach ($docs as $doc) {
        if (($doc['doc_type'] ?? null) === 'risk_assessment' && ($doc['version'] ?? null) === 'TEST-1') {
            if ($kra === null || ($doc['id'] ?? 0) > ($kra['id'] ?? 0)) {
                $kra = $doc;
            }
        }
    }
    $t->ok('F7 KRA-versie staat in de lijst', is_array($kra));
    $t->eq('F7 KRA-versie is actueel', $kra['is_current'] ?? null, true);


    $ctx->absorb(get_defined_vars());
}
