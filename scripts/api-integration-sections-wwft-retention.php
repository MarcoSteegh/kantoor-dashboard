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
