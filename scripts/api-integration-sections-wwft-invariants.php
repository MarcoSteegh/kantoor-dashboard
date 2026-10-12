<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-wwft-invariants.php
 *
 * WWFT/AMLR: invariants — snapshot tegen opslag, en de reviewtermijn
 * die uit de risicoklasse volgt (AMLR art. 26 lid 2).
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * SNAPSHOT VS SAVE INVARIANT TEST
 */
function section_snapshot_vs_save_invariant_test(TestContext $ctx): void
{
    extract($ctx->bind());

    // ========== SNAPSHOT VS SAVE INVARIANT TEST ==========
    // Bewijs dat snapshot.approval_ready exact overeenkomt met PUT-acceptatie voor 'goedgekeurd'.
    // Ook hier geldt: elk invariant krijgt een eigen dossier, anders bewijst de
    // test de volgorde van de vorige test in plaats van de snapshot-logica.
    $t->section('Snapshot vs Save Invariant');

    // Test 1: alles compleet → approval_ready = true → PUT goedgekeurd = 200
    [, $i1] = $freshDossier(8);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->ok('snapshot approval_ready = true na alle checks', ($wf['approval_ready'] ?? null) === true);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 200 wanneer approval_ready=true', $r['httpCode'], 200);
    $t->ok('PUT ok', ($r['json']['ok'] ?? null) === true);


    // Test 2: Open blocking measure → approval_ready = false → PUT goedgekeurd = 400
    [, $i2] = $freshDossier(8);
    $blockMeasure2 = [
        'measureId' => 'INVARIANT_BLOCK_' . $stamp,
        'type' => 'TEST',
        'legalBasis' => 'TEST',
        'label' => 'Invariant Test Block',
        'description' => 'Test measure for invariant',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => false,
        'appliesToProfiles' => ['STANDARD'],
        'requiredActions' => ['TEST'],
        'completed' => false,
        'status' => 'PENDING',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $i2,
        'measures' => [$blockMeasure2],
    ]);
    $t->ok('test block measure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i2);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('approval_ready = false met open measure', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i2, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 met open measure', $r['httpCode'], 400);

    // Test 3: Open CDD failure → approval_ready = false → PUT goedgekeurd = 400
    [, $i3] = $freshDossier(8);
    $cddFailure = [
        'failureId' => 'INVARIANT_CDD_' . $stamp,
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'Test CDD failure for invariant',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'Stap 1', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'SUCCESS'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $i3,
        'failures' => [$cddFailure],
    ]);
    $t->ok('CDD failure opslaan', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('approval_ready = false met open CDD', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 met open CDD', $r['httpCode'], 400);

    // Test 4: onvolledige stappen → approval_ready = false → PUT goedgekeurd = 400
    [, $i4] = $freshDossier(8);
    $openSteps = [];
    for ($n = 1; $n <= 8; $n++) $openSteps[] = ['step_number' => $n, 'status' => 'open'];
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i4, ['steps' => $openSteps]);
    $t->ok('stappen open zetten', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i4);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('approval_ready = false met open stappen', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i4, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 met open stappen', $r['httpCode'], 400);

    // Test 5: terminale status 'geweigerd' → goedgekeurd niet meer toegestaan
    [, $i5] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i5, ['dossier_status' => 'geweigerd']);
    $t->ok('status geweigerd', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i5);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('goedgekeurd niet in allowed_statuses voor geweigerd', in_array('goedgekeurd', $wf['allowed_statuses'] ?? [], true), false);
    $t->eq('approval_ready = false voor terminal status', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $i5, ['dossier_status' => 'goedgekeurd']);
    $t->eq('PUT goedgekeurd = 400 voor terminal status', $r['httpCode'], 400);

    // Test 6: review_due is een waarschuwing, geen blokkade (vereist datummanipulatie,
    // daarom alleen gecontroleerd of de snapshot de velden levert).
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $i1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->ok('snapshot levert review_due', array_key_exists('review_due', $wf ?? []));
    $t->ok('snapshot levert next_review_date', array_key_exists('next_review_date', $wf ?? []));


    $ctx->absorb(get_defined_vars());
}

/**
 * REVIEWTERMUIJN AFGELEID UIT RISICOKLASSE (AMLR art. 26 lid 2)
 */
function section_reviewtermuijn_afgeleid_uit_risicoklasse(TestContext $ctx): void
{
    extract($ctx->bind());

    // ========== REVIEWTERMUIJN AFGELEID UIT RISICOKLASSE (AMLR art. 26 lid 2) ==========
    // Kantoorbeleid: hoog 1 jaar, normaal 2 jaar, laag 5 jaar. De server leidt
    // de datum af vanaf het anker (laatste reviewdatum, anders created_at) en
    // weigert een clientwaarde die daarvan afwijkt.
    $t->section('Reviewtermijn uit risicoklasse');

    // Onafhankelijke herekening van het beleid; bewijst dat de server regelt.
    $expectedReview = function (string $anchor, int $months): string {
        $d = DateTimeImmutable::createFromFormat('!Y-m-d', $anchor, new DateTimeZone('UTC'));
        if ($d === false) $d = new DateTimeImmutable('today', new DateTimeZone('UTC'));
        return $d->modify('first day of this month')->modify('+' . $months . ' months')->format('Y-m-d');
    };

    [, $rv1] = $freshDossier(0);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $d = $r['json']['data'] ?? [];
    $createdDay = substr((string)($d['created_at'] ?? date('Y-m-d')), 0, 10);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['risk_class' => 'hoog']);
    $t->eq('PUT risicoklasse hoog = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('snapshot review_interval_months = 12 bij hoog risico', $wf['review_interval_months'] ?? null, 12);
    $t->eq(
        'next_review_date = anker + 12 maanden (hoog risico)',
        $wf['next_review_date'] ?? null,
        $expectedReview($createdDay, 12)
    );
    $t->eq('snapshot derived_review_date komt overeen', $wf['derived_review_date'] ?? null, $expectedReview($createdDay, 12));
    $t->eq('snapshot review_in_policy = true na afleiding', $wf['review_in_policy'] ?? null, true);
    $t->eq('snapshot review_anchor_date is created_at', $wf['review_anchor_date'] ?? null, $createdDay);

    // Een clientdatum die buiten het beleid valt wordt geweigerd, niet stilzwijgend
    // overgeschreven: anders zou 2030 stilzwijgend geaccepteerd worden.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['next_review_date' => '2030-01-01']);
    $t->eq('afwijkende next_review_date wordt geweigerd', $r['httpCode'], 409);
    $t->ok(
        'weigering noemt de afgeleide datum',
        str_contains((string)($r['json']['error'] ?? ''), $expectedReview($createdDay, 12))
    );
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $t->eq(
        'datum blijft ongewijzigd na geweigerde PUT',
        $r['json']['data']['workflow']['next_review_date'] ?? null,
        $expectedReview($createdDay, 12)
    );

    // Anker verschuift met de laatste reviewdatum; risicoklasse bepaalt het interval.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, [
        'last_review_date' => '2026-03-15',
        'risk_class' => 'laag',
    ]);
    $t->eq('PUT laatste reviewdatum + laag risico = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('last_review_date wordt opgeslagen', $r['json']['data']['last_review_date'] ?? null, '2026-03-15');
    $t->eq('snapshot review_anchor_date volgt laatste reviewdatum', $wf['review_anchor_date'] ?? null, '2026-03-15');
    $t->eq('snapshot review_interval_months = 60 bij laag risico', $wf['review_interval_months'] ?? null, 60);
    $t->eq(
        'next_review_date = laatste review + 60 maanden (laag risico)',
        $wf['next_review_date'] ?? null,
        $expectedReview('2026-03-15', 60)
    );

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['risk_class' => 'normaal']);
    $t->eq('PUT risicoklasse normaal = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('snapshot review_interval_months = 24 bij normaal risico', $wf['review_interval_months'] ?? null, 24);
    $t->eq(
        'next_review_date = laatste review + 24 maanden (normaal risico)',
        $wf['next_review_date'] ?? null,
        $expectedReview('2026-03-15', 24)
    );

    // Zonder vastgestelde risicoklasse blijft het korte interval gelden: een
    // niet-beoordeeld dossier mag niet stilzwijgend vijf jaar krijgen.
    [, $rv2] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv2, ['risk_class' => null]);
    $t->eq('PUT zonder risicoklasse = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv2);
    $wf = $r['json']['data']['workflow'] ?? [];
    $t->eq('niet-beoordeeld dossier valt terug op 12 maanden', $wf['review_interval_months'] ?? null, 12);

    // De termijn verschuift niet bij het opslaan van een ongerelateerd veld.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, ['purpose' => 'Ongerelateerde wijziging ' . $stamp]);
    $t->eq('PUT ongerelateerd veld = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $t->eq(
        'reviewdatum blijft stabiel na ongerelateerde opslag',
        $r['json']['data']['workflow']['next_review_date'] ?? null,
        $expectedReview('2026-03-15', 24)
    );

    // De verschuiving is auditbaar als next_review_date door het beleid verandert.
    $audit = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $rv1 . '&limit=50');
    $entries = $audit['json']['data'] ?? [];
    $reviewShift = false;
    foreach ($entries as $entry) {
        $new = json_decode((string)($entry['new_value_json'] ?? ''), true);
        $old = json_decode((string)($entry['old_value_json'] ?? ''), true);
        if (is_array($new) && array_key_exists('next_review_date', $new)) $reviewShift = true;
        if (is_array($old) && array_key_exists('next_review_date', $old)) $reviewShift = true;
    }
    $t->ok('afgeleide reviewdatumverschuiving staat in de audittrail', $reviewShift);

    // Actualisatiereden (art. 3 lid 10/11): zonder reden is een actualisatie
    // niet toetsbaar. De reden wordt opgeslagen naast de datum.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $rv1, [
        'last_review_reason' => 'Jaarlijkse herbeoordeling: geen wijzigingen.',
    ]);
    $t->eq('PUT actualisatiereden = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $t->eq(
        'actualisatiereden wordt opgeslagen',
        $r['json']['data']['last_review_reason'] ?? null,
        'Jaarlijkse herbeoordeling: geen wijzigingen.'
    );

    // Monitoringsignalen (art. 3 lid 10/11): wat is waargenomen, wat is ermee
    // gedaan en door wie. Signalen worden toegevoegd, niet vervangen.
    $r = $admin->request('GET', '/api/wwft.php?action=monitoring_signals&dossier_id=' . $rv1);
    $t->status($r, 'monitoringsignalen ophalen', 200);
    $t->ok('monitoringsignalen aanvankelijk leeg', ($r['json']['data'] ?? null) === []);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'monitoring_signals',
        'dossier_id' => $rv1,
        'signal_date' => '2026-10-01',
        'type' => 'transactieafwijking',
        'description' => 'Ongebruikelijk hoge overboeking waargenomen.',
        'follow_up' => 'Herbeoordeling ingepland.',
    ]);
    $t->status($r, 'monitoringsignaal vastleggen', 200);
    $t->ok('monitoringsignaal krijgt een id', ($r['json']['data']['id'] ?? 0) > 0);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'monitoring_signals',
        'dossier_id' => $rv1,
    ]);
    $t->status($r, 'signaal zonder type én beschrijving geweigerd', 400);

    $r = $admin->request('GET', '/api/wwft.php?action=monitoring_signals&dossier_id=' . $rv1);
    $signals = $r['json']['data'] ?? [];
    $t->eq('één signaal in de lijst', count($signals), 1);
    $t->eq('signaaltype bewaard', $signals[0]['type'] ?? null, 'transactieafwijking');

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $rv1);
    $t->eq(
        'snapshot telt de signalen',
        $r['json']['data']['workflow']['monitoring_signals_count'] ?? null,
        1
    );


    $ctx->absorb(get_defined_vars());
}
