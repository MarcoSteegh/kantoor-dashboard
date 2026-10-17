<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-wwft-osr.php
 *
 * WWFT/AMLR: Open Source Research — onderzoek, bevindingen en beoordeling met
 * functiescheiding (onderzoeker kan eigen bevinding niet bevestigen).
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Open Source Research (OSR)
 */
function section_wwft_osr(TestContext $ctx): void
{
    extract($ctx->bind());

    $t->section('Open Source Research (OSR)');

    // Eigen verse medewerkers: finder en beoordelaar moeten twee levende
    // gebruikers zijn (sessies van verwijderde gebruikers gelden niet).
    $osrFinderName = 'OSRvinder' . $stamp;
    $admin->request('POST', '/api/users.php', ['name' => $osrFinderName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $finder = new ApiClient($baseUrl);
    $r = $finder->login($osrFinderName, 'Wachtwoord123!');
    $t->ok('F-osr vinder kan inloggen', ($r['json']['ok'] ?? null) === true);
    $osrReviewerName = 'OSRbeoordelaar' . $stamp;
    $admin->request('POST', '/api/users.php', ['name' => $osrReviewerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $reviewer = new ApiClient($baseUrl);
    $r = $reviewer->login($osrReviewerName, 'Wachtwoord123!');
    $t->ok('F-osr beoordelaar kan inloggen', ($r['json']['ok'] ?? null) === true);

    [, $osrDossier] = $freshDossier(0);

    // Onderzoek starten zonder voorgeschiedenis: regel ontstaat impliciet.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
    ]);
    $t->status($r, 'F-osr onderzoek starten', 200);
    $researchId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('F-osr onderzoek krijgt een id', $researchId > 0);

    // Status, heronderzoek-datum en logboekregel vastleggen.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
        'nextSearchAt' => '2027-01-15',
        'logEntry' => ['query' => 'Test BV fraude', 'engine' => 'google'],
    ]);
    $t->status($r, 'F-osr status met logboek opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=open_source_research&dossier_id=' . $osrDossier);
    $research = $r['json']['data']['research'] ?? [];
    $t->eq('F-osr heronderzoekdatum bewaard', $research['nextSearchAt'] ?? null, '2027-01-15');
    $t->ok('F-osr logboek bevat de regel', count($research['researchLog'] ?? []) === 1);

    // Grenzen: onbekende status en ongeldig dossier.
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'open_source_research', 'dossier_id' => $osrDossier, 'status' => 'BIJNA_KLAAR']);
    $t->status($r, 'F-osr onbekende status geweigerd', 400);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'open_source_research', 'dossier_id' => 0]);
    $t->status($r, 'F-osr zonder dossier geweigerd', 400);

    // Bevinding vastleggen (als vinder): volledige beoordelingsvelden.
    $hit = [
        'subjectType' => 'UBO',
        'subjectId' => 'UBO-1',
        'subjectLabel' => 'Jan Jansen',
        'category' => 'strafrechtelijk',
        'query' => 'Jan Jansen fraude',
        'sourceName' => 'Nieuwsblad',
        'url' => 'https://example.nl/artikel',
        'title' => 'Vonnis Jan Jansen',
        'identityMatch' => 'exact',
        'sourceType' => 'nieuws',
        'sourceReliability' => 'C',
        'wwftRelevance' => 'relevant',
        'relevanceNote' => 'Mogelijk dezelfde persoon.',
        'riskFactorCategory' => 'integriteit',
        'outcome' => 'PENDING',
    ];
    $r = $finder->request('POST', '/api/wwft.php', ['action' => 'osr_hits', 'dossier_id' => $osrDossier, 'hit' => $hit]);
    $t->status($r, 'F-osr bevinding vastleggen', 200);
    $hitId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('F-osr bevinding krijgt een id', $hitId > 0);
    $r = $admin->request('GET', '/api/wwft.php?action=open_source_research&dossier_id=' . $osrDossier);
    $hits = $r['json']['data']['hits'] ?? [];
    $stored = null;
    foreach ((array)$hits as $row) {
        if ((int)($row['id'] ?? 0) === $hitId) $stored = $row;
    }
    $t->ok('F-osr bevinding terug te lezen', is_array($stored));
    $t->eq('F-osr identiteitmatch bewaard', $stored['identityMatch'] ?? null, 'exact');
    $t->eq('F-osr uitkomst PENDING', $stored['outcome'] ?? null, 'PENDING');

    // Grenzen: enums, geen object, onbekende rij.
    foreach ([
        [array_merge($hit, ['subjectType' => 'HUISDIER']), 'ongeldig subjectType'],
        [array_merge($hit, ['category' => 'roddels']), 'ongeldige categorie'],
        [array_merge($hit, ['outcome' => 'MISSCHIEN']), 'ongeldige outcome'],
        [array_merge($hit, ['identityMatch' => 'ongeveer']), 'ongeldige match'],
        ['geen object', 'geen object'],
    ] as [$badHit, $label]) {
        $r = $finder->request('POST', '/api/wwft.php', ['action' => 'osr_hits', 'dossier_id' => $osrDossier, 'hit' => $badHit]);
        $t->status($r, "F-osr $label geweigerd", 400);
    }
    $r = $finder->request('POST', '/api/wwft.php', [
        'action' => 'osr_hits', 'dossier_id' => $osrDossier,
        'hit' => array_merge($hit, ['id' => 999999999]),
    ]);
    $t->status($r, 'F-osr onbekende bevinding bijwerken -> 404', 404);

    // Functiescheiding: zonder reviewer/beheerdersrol geen bevestiging; wie
    // wél mag bevestigen kan alsnog niet het eigen werk bevestigen (409).
    // De vastlegger mag de eindresultaat niet zelf vastleggen — een andere
    // bevoegde persoon kan dat direct mee (geen wachtrij op de reviewer).
    $r = $finder->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $hitId, 'outcome' => 'HIT']);
    $t->status($r, 'F-osr vinder zonder reviewerrol geweigerd', 403);
    $r = $reviewer->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $hitId, 'outcome' => 'HIT']);
    $t->status($r, 'F-osr derde zonder reviewerrol geweigerd', 403);
    // De vinder (vastlegger) bevoegt de eigen bevinding niet zelf; de
    // beheerder (niet de vastlegger) wel — zo hoeft niemand te wachten op de
    // reviewer. De 409 voor de vastlegger zelf wordt hieronder bewezen met de
    // beheerder als vastlegger.
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $hitId, 'outcome' => 'HIT']);
    $t->status($r, 'F-osr bevoegde bevestigt bevinding van collega', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=open_source_research&dossier_id=' . $osrDossier);
    $confirmed = null;
    foreach ((array)($r['json']['data']['hits'] ?? []) as $row) {
        if ((int)($row['id'] ?? 0) === $hitId) $confirmed = $row;
    }
    $t->eq('F-osr uitkomst HIT bewaard', $confirmed['outcome'] ?? null, 'HIT');
    $t->ok('F-osr bevestiger is de beheerder', ((int)($confirmed['confirmedBy'] ?? 0)) === 1);

    // Een beheerder mag bevestigen, maar niet zijn eigen bevinding: eerst een
    // melding als beheerder vastleggen en die dan zelf beoordelen.
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'osr_hits', 'dossier_id' => $osrDossier, 'hit' => $hit]);
    $adminHitId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('F-osr beheerdersbevinding vastgelegd', $adminHitId > 0);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $adminHitId, 'outcome' => 'HIT']);
    $t->status($r, 'F-osr eigen bevinding bevestigen geweigerd', 409);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $hitId, 'outcome' => 'MISSCHIEN']);
    $t->status($r, 'F-osr onbekende uitkomst geweigerd', 400);

    // Onbeslist vereist een toelichting (422) en pas een eindresultaat zodra een
    // heronderzoek-datum op het onderzoeksdossier staat. De eerste bevinding
    // heeft beide (note + nextSearchAt), dus een tweede zonder toelichting is
    // nodig om de weigering te bewijzen.
    $r = $finder->request('POST', '/api/wwft.php', [
        'action' => 'osr_hits', 'dossier_id' => $osrDossier,
        'hit' => array_merge($hit, ['subjectLabel' => 'Jansen, A.', 'relevanceNote' => '']),
    ]);
    $bareHitId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('F-osr tweede bevinding zonder toelichting vastgelegd', $bareHitId > 0);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $bareHitId, 'outcome' => 'INCONCLUSIVE']);
    $t->status($r, 'F-osr onbeslist zonder toelichting geweigerd', 422);
    // Zonder toelichting is alleen een CLEAR-mogelijk.
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $bareHitId, 'outcome' => 'CLEAR']);
    $t->status($r, 'F-osr onbeslist zonder toelichting afgehandeld als CLEAR', 200);

    // Bevestigen als beheerder: uitkomst + bevestiger vastgelegd.
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'osr_review', 'dossier_id' => $osrDossier, 'hit_id' => $hitId, 'outcome' => 'HIT']);
    $t->status($r, 'F-osr bevinding bevestigen', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=open_source_research&dossier_id=' . $osrDossier);
    $confirmed = null;
    foreach ((array)($r['json']['data']['hits'] ?? []) as $row) {
        if ((int)($row['id'] ?? 0) === $hitId) $confirmed = $row;
    }
    $t->eq('F-osr uitkomst HIT bewaard', $confirmed['outcome'] ?? null, 'HIT');
    $t->ok('F-osr bevestiger vastgelegd', ((int)($confirmed['confirmedBy'] ?? 0)) > 0);

    // Afleiding: bevestigde integriteit-HIT wordt RF_ADVERSE-factor.
    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $osrDossier);
    $factorIds = array_column($r['json']['data'] ?? [], 'factorId');
    $t->ok('F-osr RF_ADVERSE afgeleid', in_array('RF_ADVERSE', $factorIds, true));

    // Terugdraaien: CLEAR wist de afgeleide factor weer.
    $r = $finder->request('POST', '/api/wwft.php', [
        'action' => 'osr_hits', 'dossier_id' => $osrDossier,
        'hit' => array_merge($hit, ['id' => $hitId, 'outcome' => 'CLEAR']),
    ]);
    $t->status($r, 'F-osr bevinding op CLEAR zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $osrDossier);
    $factorIds = array_column($r['json']['data'] ?? [], 'factorId');
    $t->ok('F-osr RF_ADVERSE verdwijnt bij CLEAR', !in_array('RF_ADVERSE', $factorIds, true));

    // Signaal (geen blokkade): openstaande bevindingen staan in het snapshot.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $osrDossier);
    $wf = $r['json']['data']['workflow'] ?? [];
    $openHits = $wf['open_osr_hits'] ?? null;
    $t->ok('F-osr snapshot meldt openstaande bevindingen', is_array($openHits));
    $subjects = array_column($openHits ?? [], 'subject_label');
    $t->ok('F-osr openstaande bevinding genoemd', in_array('Jan Jansen', $subjects, true));
    $t->eq('F-osr heronderzoek niet verstreken', $wf['osr_review_due'] ?? null, false);

    // Verstreken heronderzoek-datum wordt gesignaleerd.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
        'nextSearchAt' => '2020-01-15',
    ]);
    $t->status($r, 'F-osr heronderzoekdatum naar verleden zetten', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $osrDossier);
    $t->eq('F-osr verstreken heronderzoek gesignaleerd', $r['json']['data']['workflow']['osr_review_due'] ?? null, true);

    $r = $finder->request('POST', '/api/wwft.php', [
        'action' => 'osr_hits', 'dossier_id' => $osrDossier,
        'hit' => array_merge($hit, ['query' => str_repeat('q', 4001)]),
    ]);
    $t->status($r, 'F-osr te lange zoekopdracht geweigerd', 400);

    // Zoekuitkomst bij registratie (optie B): de medewerker legt vast of de
    // uitgevoerde zoekopdracht iets opleverde; de uitvoerder is bij naam
    // terug te lezen in het logboek.
    $r = $reviewer->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
        'logEntry' => ['subjectType' => 'UBO', 'subjectId' => 'UBO-1', 'subjectLabel' => 'Jan Jansen', 'category' => 'financieel', 'query' => '"Jan Jansen" (fraude OR corruptie)', 'outcome' => 'NO_HIT'],
    ]);
    $t->status($r, 'F-osr zoekopdracht zonder bevinding registreren', 200);
    $r = $reviewer->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
        'logEntry' => ['subjectType' => 'UBO', 'subjectId' => 'UBO-1', 'subjectLabel' => 'Jan Jansen', 'category' => 'financieel', 'query' => '"Jan Jansen" (fraude OR corruptie)', 'outcome' => 'HIT_PENDING'],
    ]);
    $t->status($r, 'F-osr zoekopdracht met bevinding-uitkomst registreren', 200);
    $r = $reviewer->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
        'logEntry' => ['query' => 'x', 'outcome' => 'MISSCHIEN'],
    ]);
    $t->status($r, 'F-osr ongeldige zoekuitkomst geweigerd', 400);
    $r = $admin->request('GET', '/api/wwft.php?action=open_source_research&dossier_id=' . $osrDossier);
    $logRows = $r['json']['data']['research']['researchLog'] ?? [];
    $lastLog = end($logRows);
    $t->eq('F-osr jongste logregel heeft uitkomst', $lastLog['entry']['outcome'] ?? null, 'HIT_PENDING');
    $t->eq('F-osr uitvoerder bij naam bekend', $lastLog['byName'] ?? null, $osrReviewerName);

    // OpenSanctions-registratie (subject-breed): dezelfde resultaatkeuze als
    // bij Google; de engine staat in de regel zodat beide uit elkaar blijven.
    $r = $reviewer->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
        'logEntry' => ['subjectType' => 'UBO', 'subjectId' => 'UBO-1', 'subjectLabel' => 'Jan Jansen', 'category' => '', 'query' => 'Jan Jansen', 'engine' => 'opensanctions', 'outcome' => 'NO_HIT'],
    ]);
    $t->status($r, 'F-osr OpenSanctions-zoekopdracht registreren', 200);
    $r = $reviewer->request('POST', '/api/wwft.php', [
        'action' => 'open_source_research',
        'dossier_id' => $osrDossier,
        'status' => 'IN_PROGRESS',
        'logEntry' => ['query' => 'x', 'engine' => 'bing', 'outcome' => 'NO_HIT'],
    ]);
    $t->status($r, 'F-osr ongeldige zoekmachine geweigerd', 400);
    $r = $admin->request('GET', '/api/wwft.php?action=open_source_research&dossier_id=' . $osrDossier);
    $logRows = $r['json']['data']['research']['researchLog'] ?? [];
    $lastLog = end($logRows);
    $t->eq('F-osr jongste logregel is OpenSanctions', $lastLog['entry']['engine'] ?? null, 'opensanctions');
    $t->eq('F-osr OpenSanctions-uitvoerder bekend', $lastLog['byName'] ?? null, $osrReviewerName);

    // Vertrekkende onderzoeker: verwijderen lukt (SET NULL) en de bevinding
    // blijft bewaard met het actor-spoor in de audit.
    $finderId = (int)$integrationPdo->query("SELECT id FROM users WHERE name = 'OSRvinder$stamp'")->fetchColumn();
    $t->ok('F-osr vinder-id bekend', $finderId > 0);
    $r = $admin->request('DELETE', '/api/users.php?id=' . $finderId);
    $t->status($r, 'F-osr onderzoeker verwijderen lukt', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=open_source_research&dossier_id=' . $osrDossier);
    $orphan = null;
    foreach ((array)($r['json']['data']['hits'] ?? []) as $row) {
        if ((int)($row['id'] ?? 0) === $hitId) $orphan = $row;
    }
    $t->ok('F-osr bevinding blijft bewaard', is_array($orphan));
    $t->eq(
        'F-osr vinder geanonimiseerd',
        array_key_exists('foundBy', $orphan ?? []) ? $orphan['foundBy'] : 'sleutel ontbreekt',
        null
    );

    // Auditspoor: onderzoek én bevindingen zijn vastgelegd.
    $auditCount = (int)$integrationPdo->query(
        "SELECT COUNT(*) FROM wwft_audit_trail WHERE dossier_id = $osrDossier AND entity IN ('wwft_open_source_research', 'wwft_osr_hits')"
    )->fetchColumn();
    $t->ok('F-osr auditspoor bestaat', $auditCount >= 3);

    $ctx->absorb(get_defined_vars());
}
