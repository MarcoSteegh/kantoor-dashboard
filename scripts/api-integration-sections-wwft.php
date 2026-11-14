<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-wwft.php
 *
 * WWFT/AMLR: de dossierketen zelf, plus dossierteam, risicofactoren en
 * de inhouds-gate.
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * WWFT/AMLR
 */
function section_wwft_amlr(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- WWFT/AMLR ----------

    $t->section('WWFT/AMLR');

    // De volledige PEP-keten (Art. 42): PEP leidt niet automatisch tot een hoger
    // profiel, maar zolang de verplichte PEP-maatregel (senior approval, herkomst
    // en bestemmingswijze van middelen, monitoring) openstaat, mag het dossier
    // absoluut niet worden goedgekeurd. Pas na het afronden van die maatregel
    // kan het dossier afgerond worden.

    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT PEP Klant $stamp",
        'client_number' => 'WW-' . $stamp,
        'birthdate' => '1985-03-14',
    ]);
    $t->ok('wwft client aanmaken', ($r['json']['ok'] ?? null) === true);
    $wwftClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('wwft client id > 0', $wwftClientId > 0);

    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $wwftClientId]);
    $t->status($r, 'wwft dossier aanmaken', 200);
    $t->ok('wwft dossier create ok', ($r['json']['ok'] ?? null) === true);
    $wwftId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('wwft dossier id > 0', $wwftId > 0);

    require_once __DIR__ . '/../api/db.php';
    $integrationPdo = db();
    $auditIdStmt = $integrationPdo->prepare('SELECT id FROM wwft_audit_trail WHERE dossier_id = ? ORDER BY id DESC LIMIT 1');
    $auditIdStmt->execute([$wwftId]);
    $auditId = (int)$auditIdStmt->fetchColumn();
    $t->ok('WWFT create-auditrecord bestaat voor immutable test', $auditId > 0);
    $updateRejected = false;
    try {
        $integrationPdo->prepare('UPDATE wwft_audit_trail SET action = ? WHERE id = ?')->execute(['tampered', $auditId]);
    } catch (PDOException $e) {
        $updateRejected = ($e->errorInfo[0] ?? '') === '45000';
    }
    $t->ok('database weigert directe UPDATE van WWFT-auditrecord', $updateRejected);
    $deleteRejected = false;
    try {
        $integrationPdo->prepare('DELETE FROM wwft_audit_trail WHERE id = ?')->execute([$auditId]);
    } catch (PDOException $e) {
        $deleteRejected = ($e->errorInfo[0] ?? '') === '45000';
    }
    $t->ok('database weigert directe DELETE van WWFT-auditrecord', $deleteRejected);

    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT Atomic Rollback $stamp",
        'client_number' => 'WA-' . $stamp,
        'birthdate' => '1985-03-14',
    ]);
    $atomicClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('rollback-testklant aangemaakt', $atomicClientId > 0);
    $stepFailureTrigger = 'it_fail_wwft_step_' . $stamp;
    $triggerInstalled = false;
    try {
        $integrationPdo->exec("CREATE TRIGGER `$stepFailureTrigger` BEFORE INSERT ON wwft_steps FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'integration-forced-step-failure'");
        $triggerInstalled = true;
    } catch (PDOException) {
        $triggerInstalled = false;
    }
    $t->ok('tijdelijke stap-fouttrigger geïnstalleerd', $triggerInstalled);
    if ($triggerInstalled) {
        try {
            $failedCreate = $admin->request('POST', '/api/wwft.php', [
                'action' => 'create',
                'client_id' => $atomicClientId,
            ]);
            $t->ok('stapfout meldt dossieraanmaak als mislukt', ($failedCreate['json']['ok'] ?? true) === false);
            $countDossier = $integrationPdo->prepare('SELECT COUNT(*) FROM wwft_dossiers WHERE client_id = ?');
            $countDossier->execute([$atomicClientId]);
            $t->eq('rollback verwijdert half aangemaakt dossier', (int)$countDossier->fetchColumn(), 0);
        } finally {
            $integrationPdo->exec("DROP TRIGGER IF EXISTS `$stepFailureTrigger`");
        }
    }
    $admin->request('DELETE', '/api/clients.php?id=' . $atomicClientId);

    // F3: faalt het schrijven van de WWFT-audittrail, dan moet de mutatie
    // volledig terugdraaien in plaats van stil door te gaan zonder juridisch
    // spoor. De dossieraanmaak gebeurt daarom vóór het installeren van de
    // fouttrigger, zodat alleen de stapmutatie + auditinsert falen.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT Audit Rollback $stamp",
        'client_number' => 'WU-' . $stamp,
        'birthdate' => '1985-03-14',
    ]);
    $auditClientId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $auditClientId]);
    $auditDossierId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('audit-rollback-dossier aangemaakt', $auditDossierId > 0);
    $auditFailureTrigger = 'it_fail_wwft_audit_' . $stamp;
    $auditTriggerInstalled = false;
    try {
        $integrationPdo->exec("CREATE TRIGGER `$auditFailureTrigger` BEFORE INSERT ON wwft_audit_trail FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'integration-forced-audit-failure'");
        $auditTriggerInstalled = true;
    } catch (PDOException) {
        $auditTriggerInstalled = false;
    }
    $t->ok('tijdelijke audit-fouttrigger geïnstalleerd', $auditTriggerInstalled);
    if ($auditTriggerInstalled) {
        try {
            $r = $admin->request('PUT', '/api/wwft.php?id=' . $auditDossierId, [
                'steps' => [['step_number' => 1, 'status' => 'gereed', 'notes' => 'mag niet bewaard blijven']],
            ]);
            $t->ok('auditfout laat stapmutatie mislukken', ($r['json']['ok'] ?? true) === false);

            $auditStepStmt = $integrationPdo->prepare('SELECT status, notes FROM wwft_steps WHERE dossier_id = ? AND step_number = 1');
            $auditStepStmt->execute([$auditDossierId]);
            $auditStepRow = $auditStepStmt->fetch(PDO::FETCH_ASSOC) ?: [];
            $t->eq('auditfout draait stapstatus terug', $auditStepRow['status'] ?? null, 'open');
            $t->ok('auditfout laat geen stapnotitie achter', ($auditStepRow['notes'] ?? null) === null);

            $auditCountStmt = $integrationPdo->prepare('SELECT COUNT(*) FROM wwft_audit_trail WHERE dossier_id = ?');
            $auditCountStmt->execute([$auditDossierId]);
            $t->eq('auditfout schrijft geen extra auditrij', (int)$auditCountStmt->fetchColumn(), 1);
        } finally {
            $integrationPdo->exec("DROP TRIGGER IF EXISTS `$auditFailureTrigger`");
        }
    }

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('nieuw WWFT-dossier bevat direct alle stappen', count($r['json']['data']['steps'] ?? []), 8);

    $r = $admin->request('DELETE', '/api/clients.php?id=' . $wwftClientId);
    $t->status($r, 'client met WWFT-dossier verwijderen wordt geblokkeerd', 409);
    $t->matches('clientverwijdering meldt gekoppeld WWFT-dossier', (string)($r['json']['error'] ?? ''), '/WWFT\/AMLR-dossier aan gekoppeld/');

    $r = $admin->request('DELETE', '/api/wwft.php?id=' . $wwftId);
    $t->status($r, 'WWFT-dossier hard verwijderen wordt geblokkeerd', 409);
    $t->matches('dossierverwijdering meldt gegevensverliesbeveiliging', (string)($r['json']['error'] ?? ''), '/Hard verwijderen.*uitgeschakeld/');
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->ok('WWFT-dossier blijft bestaan na geblokkeerde verwijderingen', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, [
        'relationship_ended_at' => '2026-09-30',
        'relationship_refused_at' => '2026-09-29',
        'steps' => [[
            'step_number' => 1,
            'status' => 'in_progress',
            'reference_folder' => 'P0 - WWFT',
            'reference_detail' => 'KvK-controle.pdf',
            'notes' => 'Controle opnieuw uitgevoerd',
            'data' => ['extra' => 'Bron: handelsregister'],
        ]],
    ]);
    $t->status($r, 'relatie-retentieankers en stap opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('relatie-einddatum wordt teruggeleverd', $r['json']['data']['relationship_ended_at'] ?? null, '2026-09-30');
    $t->eq('relatie-weigeringsdatum wordt teruggeleverd', $r['json']['data']['relationship_refused_at'] ?? null, '2026-09-29');
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $anchorAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (is_array($newValues) && array_key_exists('relationship_ended_at', $newValues)) {
            $anchorAudit = [
                'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
                'new' => $newValues,
            ];
            break;
        }
    }
    $t->ok('audit-snapshot van dossierupdate bestaat', is_array($anchorAudit));
    $t->ok('oude relatie-einddatum expliciet null in audit-snapshot', is_array($anchorAudit['old']) && array_key_exists('relationship_ended_at', $anchorAudit['old']) && $anchorAudit['old']['relationship_ended_at'] === null);
    $t->eq('nieuwe relatie-einddatum in audit-snapshot', $anchorAudit['new']['relationship_ended_at'] ?? null, '2026-09-30');
    $t->ok('oude relatie-weigeringsdatum expliciet null in audit-snapshot', is_array($anchorAudit['old']) && array_key_exists('relationship_refused_at', $anchorAudit['old']) && $anchorAudit['old']['relationship_refused_at'] === null);
    $t->eq('nieuwe relatie-weigeringsdatum in audit-snapshot', $anchorAudit['new']['relationship_refused_at'] ?? null, '2026-09-29');
    $t->eq('oude stapstatus in audit-snapshot', $anchorAudit['old']['steps']['1']['status'] ?? null, 'open');
    $t->eq('nieuwe stapstatus in audit-snapshot', $anchorAudit['new']['steps']['1']['status'] ?? null, 'in_progress');
    $t->ok('oude stapnotitie expliciet null in audit-snapshot', is_array($anchorAudit['old']['steps']['1'] ?? null) && array_key_exists('notes', $anchorAudit['old']['steps']['1']) && $anchorAudit['old']['steps']['1']['notes'] === null);
    $t->eq('nieuwe stapnotitie in audit-snapshot', $anchorAudit['new']['steps']['1']['notes'] ?? null, 'Controle opnieuw uitgevoerd');
    $t->eq('from_status blijft de dossierstatus', $anchorAudit['new']['from_status'] ?? null, 'nieuw');
    // Uitvoerdersnaam: audit-regels vermelden wie wijzigde (user_name-JOIN);
    // user_id 0 is een systeemactie zonder ingelogde gebruiker.
    $auditNames = array_column(($r['json']['data'] ?? []), 'user_name');
    $t->ok('audit-regels vermelden de uitvoerdersnaam', in_array('admin', $auditNames, true));
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, [
        'relationship_ended_at' => 'niet-een-datum',
    ]);
    $t->status($r, 'ongeldige relatie-einddatum geweigerd', 400);

    // De behandelaar-/beoordelaarselectie is leeg als action=users faalt;
    // daarom deze actie expliciet afdekken (users heeft geen 'active'-kolom).
    $wwftWorkerName = 'wwftworker' . $stamp;
    $r = $admin->request('POST', '/api/users.php', ['name' => $wwftWorkerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('wwft-testmedewerker aanmaken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/users.php');
    $wwftWorkerId = (int)(current(array_filter(
        $r['json']['data'] ?? [],
        static fn($u) => ($u['name'] ?? '') === $wwftWorkerName
    ))['id'] ?? 0);
    $t->ok('wwft-testmedewerker id gevonden', $wwftWorkerId > 0);

    $seniorName = 'seniorapprover' . $stamp;
    $seniorPassword = 'SeniorTest1234!';
    $r = $admin->request('POST', '/api/users.php', [
        'name' => $seniorName,
        'password' => $seniorPassword,
        'role' => 'senior_goedkeurder',
    ]);
    $t->ok('senior-goedkeurder aanmaken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/users.php');
    $seniorUserId = (int)(current(array_filter(
        $r['json']['data'] ?? [],
        static fn($u) => ($u['name'] ?? '') === $seniorName
    ))['id'] ?? 0);
    $t->ok('senior-goedkeurder id gevonden', $seniorUserId > 0);

    $seniorProbe = new ApiClient($baseUrl);
    $seniorStart = $seniorProbe->request('POST', '/api/login.php', [
        'name' => $seniorName,
        'password' => $seniorPassword,
    ], false);
    $t->ok('senior-goedkeurder login vereist MFA', ($seniorStart['json']['mfaRequired'] ?? null) === true);
    $senior = new ApiClient($baseUrl);
    $r = $senior->login($seniorName, $seniorPassword);
    $t->status($r, 'senior-goedkeurder MFA-login', 200);
    $t->ok('senior-goedkeurder MFA-login ok', ($r['json']['ok'] ?? null) === true
        && ($r['json']['user']['role'] ?? null) === 'senior_goedkeurder');

    $r = $admin->request('GET', '/api/wwft.php?action=users');
    $t->status($r, 'wwft users-lijst', 200);
    $t->ok('wwft users ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('wwft users is een lijst', is_array($r['json']['data'] ?? null));
    $t->ok('wwft users bevat de medewerker (behandelaar te kiezen)', is_array($r['json']['data'] ?? null)
        && count(array_filter($r['json']['data'], static fn($u) => ($u['name'] ?? '') === $wwftWorkerName
            && (int)($u['id'] ?? 0) === $wwftWorkerId)) === 1);
    $t->ok('wwft users-items hebben id en naam', is_array($r['json']['data'] ?? null)
        && count($r['json']['data']) > 0
        && (int)($r['json']['data'][0]['id'] ?? 0) > 0
        && ($r['json']['data'][0]['name'] ?? '') !== '');
    $t->ok('wwft users geeft geen wachtwoorden of rollen terug', is_array($r['json']['data'] ?? null)
        && count($r['json']['data']) > 0
        && !array_key_exists('password_hash', $r['json']['data'][0])
        && !array_key_exists('role', $r['json']['data'][0]));

    // Behandelaar is daadwerkelijk instelbaar en komt terug in het team.
    // De oorspronkelijke behandelaar (aanmelder bij create) wordt teruggezet,
    // zodat de ~40 latere assertions over dit dossier onveranderd blijven.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $originalHandlerId = (int)($r['json']['data']['handler_id'] ?? 0);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['handler_id' => $wwftWorkerId]);
    $t->status($r, 'wwft behandelaar instellen', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('behandelaar opgeslagen', (int)($r['json']['data']['handler_id'] ?? 0), $wwftWorkerId);
    $t->eq('team.handlerId bevat medewerker', (int)($r['json']['data']['team']['handlerId'] ?? 0), $wwftWorkerId);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['handler_id' => $originalHandlerId]);
    $t->status($r, 'oorspronkelijke behandelaar herstellen', 200);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->status($r, 'wwft dossier detail', 200);
    $t->eq('dossier begint als nieuw', $r['json']['data']['dossier_status'] ?? null, 'nieuw');
    $t->eq('dossier heeft 8 TIKL-stappen', count($r['json']['data']['steps'] ?? []), 8);

    // Werkstroom-snapshot: de server is de enige bron van waarheid; de frontend
    // spiegelt uitsluitend toegestane overgangen en blokkades.
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->ok('detail bevat werkstroom-snapshot', is_array($wf));
    $t->ok('nieuw → in_onderzoek toegestaan', is_array($wf['allowed_statuses'] ?? null) && in_array('in_onderzoek', $wf['allowed_statuses'], true));
    $t->ok('nieuw → goedgekeurd is een toegestane overgang', is_array($wf['allowed_statuses'] ?? null) && in_array('goedgekeurd', $wf['allowed_statuses'], true));
    $t->eq('goedkeuring nog niet klaar (stappen open)', $wf['approval_ready'] ?? null, false);
    $t->ok('blokkades vermeld bij open stappen', is_array($wf['approval_blocked_reasons'] ?? null) && count($wf['approval_blocked_reasons']) >= 1);
    $t->eq('8 stappen nog open in snapshot', count($wf['missing_steps'] ?? []), 8);

    // 1) Nog niet alle stappen gereed -> goedkeuring geweigerd.
    $openSteps = [];
    for ($n = 1; $n <= 8; $n++) $openSteps[] = ['step_number' => $n, 'status' => 'open'];
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['steps' => $openSteps, 'dossier_status' => 'goedgekeurd']);
    $t->ok('goedgekeurd met open stappen -> geweigerd', ($r['json']['ok'] ?? null) === false);
    $t->matches('blokkade melding stappen', (string)($r['json']['error'] ?? ''), '/stappen .*gereed/i');

    $doneSteps = [];
    for ($n = 1; $n <= 8; $n++) $doneSteps[] = ['step_number' => $n, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT', 'notes' => "Stap $n afgerond (integratietest)."];
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, [
        'steps' => $doneSteps,
        'purpose' => 'Integratietest: doel en aard van de zakelijke relatie.',
        'conclusion' => 'Integratietest: conclusie van het cliëntonderzoek.',
        'decision' => 'Integratietest: besluit over het aangaan van de relatie.',
        // De entiteitsgegevens (art. 33 lid 2) horen bij een volledig dossier,
        // zodat de goedkeuringsgate niet op ontbrekende gegevens afvangt.
        'statutory_name' => 'WWFT PEP Test BV',
        'trade_name' => 'WWFT PEP Test',
        'entity_address_line' => 'Testlaan 1',
        'entity_postal_code' => '1234 AB',
        'entity_city' => 'Teststad',
        'entity_country' => 'Nederland',
        'seat_country' => 'Nederland',
        'entity_data_source' => 'kantoor',
        'cdd_form' => 'standaard',
        'cdd_form_reason' => 'Regulier onderzoek (integratietest).',
    ]);
    $t->status($r, 'alle stappen gereed zetten', 200);
    $t->ok('stappen gereed zetten ok', ($r['json']['ok'] ?? null) === true);

    // UBO-registercontrole (art. 4 lid 2): zonder check-record blokkeert de
    // gate voor een rechtspersoon, dus de flow legt er een vast.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_register_check',
        'dossier_id' => $wwftId,
        'method' => 'uittreksel',
        'checked_at' => '2026-10-01',
        'source' => 'Uittreksel via de cliënt (integratietest).',
        'outcome' => 'match',
    ]);
    $t->status($r, 'registercontrole vastleggen voor goedkeuring', 200);

    // 2) Bevestigde PEP-screening activeert de server-afgeleide Art. 42-maatregel.
    $pepFinding = [
        'findingId' => 'PEP_TEST_' . $stamp,
        'type' => 'PEP_MATCH',
        'status' => 'CONFIRMED_MATCH',
        'details' => 'Integratietest: bevestigde PEP-match',
        'screenedAt' => date('Y-m-d H:i:s'),
        'screenedBy' => 1,
        'source' => 'INTEGRATION_TEST',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $wwftId,
        'findings' => [$pepFinding],
    ]);
    $t->status($r, 'bevestigde PEP-screening opslaan', 200);
    $t->ok('PEP-screening activeert servermaatregel', ($r['json']['ok'] ?? null) === true);

    // Test daarnaast dat lijstvervanging de server-afgeleide maatregel niet kan verwijderen.
    $pepMeasure = [
        'measureId' => 'PEP_ENHANCED_CDD',
        'type' => 'PEP_MEASURES',
        'legalBasis' => 'AMLR Art. 42',
        'label' => 'PEP Enhanced Due Diligence',
        'description' => 'Senior management approval, source of wealth/funds verification, enhanced ongoing monitoring',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => true,
        'appliesToProfiles' => ['LOW', 'STANDARD', 'HIGH', 'UNDETERMINED'],
        'requiredActions' => [
            'SENIOR_APPROVAL',
            'SOURCE_OF_WEALTH_VERIFICATION',
            'SOURCE_OF_FUNDS_VERIFICATION',
            'ENHANCED_MONITORING',
        ],
        'completed' => false,
        'status' => 'PENDING',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [$pepMeasure],
    ]);
    $t->status($r, 'PEP-maatregel opslaan', 200);
    if ($r['httpCode'] !== 200) {
        // Zonder deze regel blijft de oorzaak onzichtbaar: alle volgende
        // WWFT-asserties cascading-falen omdat de maatregel ontbreekt.
        $t->ok('PEP-maatregel foutmelding', false, substr($r['raw'], 0, 300));
    }
    $t->ok('PEP-maatregel opslaan ok', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [],
    ]);
    $t->status($r, 'lijstvervanging kan PEP-maatregel niet verwijderen', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $t->ok('PEP-maatregel blijft bestaan na lege vervanging', count($r['json']['data'] ?? []) === 1);
    $t->eq('senior-goedkeuring blijft serververplicht', $r['json']['data'][0]['requiresSeniorApproval'] ?? null, true);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $pendingMeasureAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_mandatory_measures') continue;
        $newMeasures = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (is_array($newMeasures) && ($newMeasures[0]['status'] ?? '') === 'PENDING') {
            $pendingMeasureAudit = [
                'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
                'new' => $newMeasures,
            ];
            break;
        }
    }
    $t->ok('audit-snapshot van verplichte maatregel bestaat', is_array($pendingMeasureAudit));
    $t->ok('oude servermaatregel blijft in audit-snapshot', is_array($pendingMeasureAudit['old'])
        && count($pendingMeasureAudit['old']) === 1
        && ($pendingMeasureAudit['old'][0]['measure_id'] ?? '') === 'PEP_ENHANCED_CDD');
    $t->eq('nieuwe maatregelstatus volledig vastgelegd', $pendingMeasureAudit['new'][0]['status'] ?? null, 'PENDING');

    // 3) Zolang de blokkerende PEP-maatregel openstaat: goedkeuring geweigerd
    //    én de status blijft ongewijzigd (transactie wordt teruggedraaid).
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['dossier_status' => 'goedgekeurd']);
    $t->ok('goedgekeurd met openstaande PEP-maatregel -> geweigerd', ($r['json']['ok'] ?? null) === false);
    $t->matches('blokkade melding maatregel', (string)($r['json']['error'] ?? ''), '/verplichte maatregelen/');

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('status na geweigerde goedkeuring ongewijzigd', $r['json']['data']['dossier_status'] ?? null, 'nieuw');
    $wf2 = $r['json']['data']['workflow'] ?? null;
    $t->ok('blokkerende PEP-maatregel zichtbaar in snapshot', is_array($wf2['blocking_measures'] ?? null) && count($wf2['blocking_measures']) === 1);
    $t->eq('goedkeuring geblokkeerd door PEP-maatregel', $wf2['approval_ready'] ?? null, false);
    $t->ok('blokkadereden voor PEP-maatregel vermeld', is_array($wf2['approval_blocked_reasons'] ?? null) && count($wf2['approval_blocked_reasons']) >= 1);

    // 4) Correct vervolg: de PEP-maatregel afronden (senior approval verleend,
    //    herkomst en bestemmingswijze van middelen vastgesteld, monitoring actief).
    $pepMeasure['completed'] = true;
    $pepMeasure['status'] = 'COMPLETED';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [$pepMeasure],
    ]);
    $t->status($r, 'PEP-maatregel afronden', 200);
    $t->ok('PEP-maatregel afronden ok', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $completedMeasureAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_mandatory_measures') continue;
        $newMeasures = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (is_array($newMeasures) && ($newMeasures[0]['status'] ?? '') === 'COMPLETED') {
            $completedMeasureAudit = [
                'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
                'new' => $newMeasures,
            ];
            break;
        }
    }
    $t->ok('audit-snapshot maatregelafronding bestaat', is_array($completedMeasureAudit));
    $t->eq('oude maatregelstatus vastgelegd', $completedMeasureAudit['old'][0]['status'] ?? null, 'PENDING');
    $t->eq('nieuwe maatregelstatus vastgelegd', $completedMeasureAudit['new'][0]['status'] ?? null, 'COMPLETED');

    // 5) Afronding van de maatregel vervangt de afzonderlijke senior-goedkeuring niet.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['dossier_status' => 'goedgekeurd']);
    $t->ok('goedkeuring zonder seniorbesluit geweigerd', ($r['json']['ok'] ?? null) === false);
    $t->matches('senior-goedkeuring als blokkadereden', (string)($r['json']['error'] ?? ''), '/Senior-goedkeuring ontbreekt/');

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval',
        'dossier_id' => $wwftId,
        'measure_id' => 'PEP_ENHANCED_CDD',
        'approval_note' => 'Niet-senior kan dit besluit niet nemen.',
    ]);
    $t->status($r, 'beheerder kan geen senior-goedkeuring afgeven', 403);

    $r = $senior->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval',
        'dossier_id' => $wwftId,
        'measure_id' => 'PEP_ENHANCED_CDD',
        'approval_note' => 'Herkomst middelen en verscherpte monitoring beoordeeld.',
    ]);
    $t->status($r, 'senior-goedkeuring vastleggen', 200);
    $t->ok('senior-goedkeuring actie ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $approval = $r['json']['data'][0]['seniorApproval'] ?? null;
    $t->ok('senior-goedkeuring wordt teruggeleverd', is_array($approval));
    $t->eq('senior-goedkeuring herleidbaar tot gebruiker', (int)($approval['approvedBy'] ?? 0), $seniorUserId);
    $t->eq('senior-goedkeuringstoelichting opgeslagen', $approval['note'] ?? null, 'Herkomst middelen en verscherpte monitoring beoordeeld.');

    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $t->ok('senior-goedkeuring in WWFT-audittrail', count(array_filter(
        $r['json']['data'] ?? [],
        static fn($row) => ($row['entity'] ?? '') === 'wwft_senior_approvals'
            && ($row['action'] ?? '') === 'approve'
    )) === 1);

    // 6) F6 — segregatie van taken: de behandelaar mag het seniorbesluit niet
    // zelf nemen, en die scheiding mag niet via een teamwijziging omzeild worden.
    $f6Client = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT F6 Klant $stamp",
        'client_number' => 'F6-' . substr($stamp, -10),
        'birthdate' => '1988-01-01',
        'force' => true,
    ]);
    $f6ClientId = (int)($f6Client['json']['data']['id'] ?? 0);
    $t->ok('F6 klant aangemaakt', $f6ClientId > 0);
    $f6Create = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f6ClientId]);
    $f6DossierId = (int)($f6Create['json']['data']['id'] ?? 0);
    $t->ok('F6 dossier aangemaakt', $f6DossierId > 0);
    $f6MeasureId = 'F6_PEP_' . $stamp;
    $f6Measure = [
        'measureId' => $f6MeasureId, 'type' => 'PEP_MEASURES', 'legalBasis' => 'AMLR Art. 42',
        'label' => 'F6 PEP', 'description' => 'F6', 'blocksCompletion' => true,
        'prohibitsRelationship' => false, 'requiresSeniorApproval' => true,
        'appliesToProfiles' => ['STANDARD'], 'requiredActions' => ['SENIOR_APPROVAL'],
        'completed' => false, 'status' => 'PENDING',
    ];

    // 6a) behandelaar == goedkeurder → 409
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f6DossierId, ['handler_id' => $seniorUserId]);
    $t->ok('F6 behandelaar ingesteld op senior-goedkeurder', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures', 'dossier_id' => $f6DossierId, 'measures' => [$f6Measure],
    ]);
    $t->ok('F6 senior-maatregel opgeslagen', ($r['json']['ok'] ?? null) === true);
    $r = $senior->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval', 'dossier_id' => $f6DossierId,
        'measure_id' => $f6MeasureId, 'approval_note' => 'Poging tot zelf-goedkeuring.',
    ]);
    $t->status($r, 'F6 behandelaar kan eigen dossier niet senior-goedkeuren', 409);
    $t->matches('F6 schending meldt segregatie', (string)($r['json']['error'] ?? ''), '/behandelaar/i');

    // 6b) bypass via teamwijziging geblokkeerd: laat de senior eerst onafhankelijk
    // goedkeuren en probeer daarna de senior als behandelaar in te stellen.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f6DossierId, ['handler_id' => $wwftWorkerId]);
    $t->ok('F6 behandelaar op medewerker gezet', ($r['json']['ok'] ?? null) === true);
    $r = $senior->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval', 'dossier_id' => $f6DossierId,
        'measure_id' => $f6MeasureId, 'approval_note' => 'Onafhankelijke goedkeuring.',
    ]);
    $t->status($r, 'F6 onafhankelijke senior-goedkeuring', 200);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $f6DossierId, ['handler_id' => $seniorUserId]);
    $t->eq('F6 goedkeurder kan geen behandelaar worden', $r['httpCode'], 400);
    $t->matches('F6 bypass-melding segregatie', (string)($r['json']['error'] ?? ''), '/senior-goedkeurder/i');

    // 7) F5 - autorisatiepoorten. Beleid (bewust, zie F5-besluit): elke ingelogde
    // medewerker mag WWFT-dossiers lezen, wijzigen en aanmaken. Alleen de
    // senior-goedkeurder beslist, alleen de beheerder beheert kantoorcompliance
    // en mag (soft) verwijderen. Deze tests borgen dat die poorten niet stil
    // verdwijnen bij toekomstige wijzigingen.
    $t->section('Autorisatie WWFT (F5)');

    // GET zonder sessie bereikt requireAuth() -> 401. Muterende requests zonder
    // sessie worden door de CSRF-check vóór de auth-check afgewezen -> 403
    // (bestaand patroon, zie de Alert-test/Usage/Fouten-secties).
    $t->status($anon->request('GET', '/api/wwft.php'), 'F5 GET zonder sessie -> 401', 401);
    $t->status($anon->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f6ClientId], false), 'F5 POST zonder sessie -> 403 (CSRF eerst)', 403);
    $t->status($anon->request('PUT', '/api/wwft.php?id=' . $wwftId, ['purpose' => 'F5'], false), 'F5 PUT zonder sessie -> 403 (CSRF eerst)', 403);
    $t->status($anon->request('DELETE', '/api/wwft.php?id=' . $wwftId, null, false), 'F5 DELETE zonder sessie -> 403 (CSRF eerst)', 403);

    // Aparte medewerker (rol 'medewerker') voor de rolgrenzen.
    $f5WorkerName = 'F5medewerker' . $stamp;
    $admin->request('POST', '/api/users.php', ['name' => $f5WorkerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $f5Worker = new ApiClient($baseUrl);
    $f5Login = $f5Worker->login($f5WorkerName, 'Wachtwoord123!');
    $t->ok('F5 medewerker kan inloggen', ($f5Login['json']['ok'] ?? null) === true);

    // Medewerker mag WWFT lezen, aanmaken en wijzigen (geaccepteerd beleid).
    $t->status($f5Worker->request('GET', '/api/wwft.php'), 'F5 medewerker mag dossiers lezen', 200);
    $t->status($f5Worker->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId), 'F5 medewerker mag dossierdetail lezen', 200);
    $f5Client = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT F5 Klant $stamp",
        'client_number' => 'F5-' . substr($stamp, -10),
    ]);
    $f5ClientId = (int)($f5Client['json']['data']['id'] ?? 0);
    $t->ok('F5 klant aangemaakt', $f5ClientId > 0);
    $f5Create = $f5Worker->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f5ClientId]);
    $t->status($f5Create, 'F5 medewerker mag dossier aanmaken', 200);
    $f5DossierId = (int)($f5Create['json']['data']['id'] ?? 0);
    $t->ok('F5 medewerker-dossier aangemaakt', $f5DossierId > 0);
    $f5Update = $f5Worker->request('PUT', '/api/wwft.php?id=' . $f5DossierId, ['purpose' => 'F5 wijziging door medewerker']);
    $t->status($f5Update, 'F5 medewerker mag dossier wijzigen', 200);

    // Medewerker mag geen senior-goedkeuring geven.
    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'senior_approval',
        'dossier_id' => $wwftId,
        'measure_id' => 'F5_PEP',
    ]);
    $t->status($r, 'F5 medewerker mag geen senior-goedkeuring geven -> 403', 403);

    // Medewerker mag geen kantoorcompliance instellen.
    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'office_compliance',
        'requireSecondReviewForHigh' => true,
    ]);
    $t->status($r, 'F5 medewerker mag kantoorcompliance niet instellen -> 403', 403);

    // Medewerker mag een dossier niet verwijderen.
    $r = $f5Worker->request('DELETE', '/api/wwft.php?id=' . $wwftId);
    $t->status($r, 'F5 medewerker mag dossier niet verwijderen -> 403', 403);

    $f5WorkerId = fetchUserIdByName($admin, $f5WorkerName);
    if ($f5WorkerId > 0) $admin->request('DELETE', '/api/users.php?id=' . $f5WorkerId);

    // 8) F2 - invoervalidatie van verdenkingen. Voorheen werden type/status/
    // legalBasis stilzwijgend opgeslagen, gaf een ontbrekende suspicionId een
    // SQL-fout en faalde één ongeldig item de hele lijst zonder oorzaak te
    // noemen. De meldingsinhoud blijft leesbaar voor alle ingelogde
    // medewerkers (beleidsbesluit F5), dus dit gaat puur over invoer.
    $t->section('Verdenkingen: invoervalidatie (F2)');

    $f2Client = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT F2 Klant $stamp",
        'client_number' => 'F2-' . substr($stamp, -10),
    ]);
    $f2ClientId = (int)($f2Client['json']['data']['id'] ?? 0);
    $t->ok('F2 klant aangemaakt', $f2ClientId > 0);
    $f2Create = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $f2ClientId]);
    $f2DossierId = (int)($f2Create['json']['data']['id'] ?? 0);
    $t->ok('F2 dossier aangemaakt', $f2DossierId > 0);

    $f2Post = static function (array $suspicions) use ($admin, $f2DossierId): array {
        return $admin->request('POST', '/api/wwft.php', [
            'action' => 'suspicions',
            'dossier_id' => $f2DossierId,
            'suspicions' => $suspicions,
        ]);
    };
    $f2Valid = static function (array $overrides = []) use ($stamp): array {
        return array_merge([
            'suspicionId' => 'F2_' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 8)) . $stamp,
            'type' => 'ML_SUSPICION',
            'description' => 'Mogelijke ststructurering via derde partij',
            'status' => 'REPORTED',
        ], $overrides);
    };

    $f2Base = $f2Valid(['description' => '  Basis-melding met spaties  ', 'strReference' => 'F2-REF-1']);
    $r = $f2Post([$f2Base]);
    $t->status($r, 'F2 geldige melding opslaan', 200);

    $r = $f2Post([$f2Valid(['suspicionId' => null])]);
    $t->status($r, 'F2 zonder suspicionId geweigerd', 400);
    $t->matches('F2 meldt het ontbrekende suspicionId', (string)($r['json']['error'] ?? ''), '/suspicionId/');

    $r = $f2Post([$f2Valid(['suspicionId' => '   '])]);
    $t->status($r, 'F2 lege suspicionId geweigerd', 400);

    // Aanleiding (art. 16-subjectief): ook een mislukt onderzoek of beëindigde
    // relatie, met koppeling naar het onderliggende feit.
    $r = $f2Post([$f2Valid(['trigger' => 'onbekend'])]);
    $t->status($r, 'F2 onbekende trigger geweigerd', 400);
    $t->matches('F2 noemt de toegestane triggers', (string)($r['json']['error'] ?? ''), '/unusual_transaction/');

    $r = $f2Post([$f2Base, $f2Valid([
        'trigger' => 'failed_cdd',
        'linkedFailureId' => 'PEP_EDD',
    ])]);
    $t->status($r, 'F2 melding met trigger en koppeling opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=suspicions&dossier_id=' . $f2DossierId);
    $stored = null;
    foreach (($r['json']['data'] ?? []) as $row) {
        if (($row['suspicion_id'] ?? null) === $f2Base['suspicionId']) continue;
        if (($row['trigger'] ?? null) === 'failed_cdd') $stored = $row;
    }
    $t->ok('F2 melding met trigger terug te lezen', is_array($stored));
    $t->eq('F2 trigger bewaard', $stored['trigger'] ?? null, 'failed_cdd');
    $t->eq('F2 koppeling bewaard', $stored['linked_failure_id'] ?? null, 'PEP_EDD');

    $r = $f2Post([$f2Valid(['type' => 'ml_suspicion'])]);
    $t->status($r, 'F2 onbekend type geweigerd', 400);
    $t->matches('F2 noemt de toegestane types', (string)($r['json']['error'] ?? ''), '/ML_SUSPICION/');

    $r = $f2Post([$f2Valid(['status' => 'OPEN'])]);
    $t->status($r, 'F2 onbekende status geweigerd', 400);

    $r = $f2Post([$f2Valid(['legalBasis' => 'AMLR Art. 1'])]);
    $t->status($r, 'F2 onbekende legalBasis geweigerd', 400);

    $f2Dup = $f2Valid(['suspicionId' => 'F2_DUP_' . $stamp]);
    $r = $f2Post([$f2Dup, $f2Dup]);
    $t->status($r, 'F2 duplicaat suspicionId geweigerd', 400);
    $t->matches('F2 meldt de herhaalde id', (string)($r['json']['error'] ?? ''), '/herhaalt/');

    $r = $f2Post([$f2Valid(['description' => str_repeat('a', 10001)])]);
    $t->status($r, 'F2 te lange beschrijving geweigerd', 400);
    $t->matches('F2 meldt de maximale lengte', (string)($r['json']['error'] ?? ''), '/10000 tekens/');

    $r = $f2Post([$f2Valid(['description' => ['geen tekst']])]);
    $t->status($r, 'F2 niet-tekstuele beschrijving geweigerd', 400);

    $r = $f2Post(['geen object']);
    $t->status($r, 'F2 item dat geen object is geweigerd', 400);

    $r = $f2Post([$f2Valid(['strReference' => str_repeat('r', 256)])]);
    $t->status($r, 'F2 te lange STR-referentie geweigerd', 400);

    // Geen van de afgewezen lijsten mag iets hebben weggeschreven of gewijzigd.
    $r = $admin->request('GET', '/api/wwft.php?action=suspicions&dossier_id=' . $f2DossierId);
    $t->status($r, 'F2 verdenkingen ophalen', 200);
    $f2Stored = $r['json']['data'] ?? [];
    $t->eq('F2 afgewezen lijsten laten bestaande melding intact', count($f2Stored), 2);
    $f2BaseRow = null;
    foreach ($f2Stored as $row) {
        if (($row['suspicion_id'] ?? null) === $f2Base['suspicionId']) $f2BaseRow = $row;
    }
    $t->ok('F2 basis-melding aanwezig', is_array($f2BaseRow));
    $t->eq('F2 beschrijving wordt getrimd opgeslagen', (string)($f2BaseRow['description'] ?? ''), 'Basis-melding met spaties');
    $t->eq('F2 STR-referentie opgeslagen', (string)($f2BaseRow['str_reference'] ?? ''), 'F2-REF-1');

    // Metadata-only melding zonder inhoud blijft toegestaan.
    $r = $f2Post([$f2Valid(['description' => '', 'strReference' => 'F2-REF-2', 'legalBasis' => 'Wwft Art. 16'])]);
    $t->status($r, 'F2 metadata-only melding zonder inhoud toegestaan', 200);

    // Clientwijzigingen mogen de server-afgeleide PEP-verplichtingen niet afzwakken.
    $pepMeasure['requiresSeniorApproval'] = false;
    $pepMeasure['blocksCompletion'] = false;
    $pepMeasure['requiredActions'] = [];
    $pepMeasure['legalBasis'] = 'Client supplied';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'mandatory_measures',
        'dossier_id' => $wwftId,
        'measures' => [$pepMeasure],
    ]);
    $t->status($r, 'clientwijziging maatregel weigert geen serverbeleid', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $savedPepMeasure = $r['json']['data'][0] ?? [];
    $t->eq('senior-goedkeuring blijft verplicht na clientwijziging', $savedPepMeasure['requiresSeniorApproval'] ?? null, true);
    $t->eq('PEP-maatregel blijft blokkerend na clientwijziging', $savedPepMeasure['blocksCompletion'] ?? null, true);
    $t->ok('vereiste acties blijven server-canoniek', in_array('SENIOR_APPROVAL', $savedPepMeasure['requiredActions'] ?? [], true));
    $t->eq('juridische basis blijft server-canoniek', $savedPepMeasure['legalBasis'] ?? null, 'AMLR Art. 42');
    $t->ok('bestaande goedkeuring hoort bij ongewijzigd serverbeleid', is_array($savedPepMeasure['seniorApproval'] ?? null));

    // Identificatie is een harde voorwaarde voor goedkeuring (migratie 052).
    $r = saveIdentityVerification($admin, $wwftId);
    $t->status($r, 'identiteit vastgelegd voor goedkeuring', 200);

    // Na een aparte, herleidbare senior-goedkeuring kan het dossier worden goedgekeurd.
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $wwftId, ['dossier_status' => 'goedgekeurd']);
    $t->status($r, 'goedgekeurd na voltooiing maatregel', 200);
    $t->ok('goedgekeurd na voltooiing maatregel ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $wwftId);
    $t->eq('dossier status is goedgekeurd', $r['json']['data']['dossier_status'] ?? null, 'goedgekeurd');
    $wf3 = $r['json']['data']['workflow'] ?? null;
    $t->ok('goedgekeurd dossier kent herbeoordeling als vervolg', is_array($wf3['allowed_statuses'] ?? null) && in_array('herbeoordeling', $wf3['allowed_statuses'], true));
    $t->ok('goedgekeurd is geen uitvoerbare overgang meer', !in_array('goedgekeurd', $wf3['allowed_statuses'] ?? [], true));

    // 6) De wwft-audittrail is gevuld: create + updates inclusief de statusovergang
    //    (`from_status`) van de goedgekeurde mutatie.
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $t->status($r, 'wwft audittrail ophalen', 200);
    $t->ok('audittrail bevat rijen', count($r['json']['data'] ?? []) >= 1);
    $actions = array_column($r['json']['data'] ?? [], 'action');
    $t->ok('audittrail bevat create', in_array('create', $actions, true));
    $t->ok('audittrail bevat update records', in_array('update', $actions, true));
    $hasFromStatus = false;
    foreach (($r['json']['data'] ?? []) as $row) {
        if (str_contains((string)($row['new_value_json'] ?? ''), '"from_status"')) {
            $hasFromStatus = true;
            break;
        }
    }
    $t->ok('audittrail registreert from_status bij statusovergang', $hasFromStatus);

    // 7) CDD-failures: voeg een UBO_CANNOT_BE_ESTABLISHED toe met onderzoeksstappen.
    $cddFailure = [
        'failureId' => 'CDD_TEST_001',
        'type' => 'UBO_CANNOT_BE_ESTABLISHED',
        'details' => 'UBO kan niet vastgesteld worden na uitputting identificatiemiddelen',
        'status' => 'OPEN',
        'investigationSteps' => [
            ['description' => 'KvK uittreksel opgevraagd', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'SUCCESS'],
            ['description' => 'Aandeelhoudersregister gecontroleerd', 'performedAt' => date('Y-m-d H:i:s'), 'performedBy' => 1, 'result' => 'FAILED'],
        ],
        'consequence' => 'BLOCK_RELATIONSHIP',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'cdd_failures',
        'dossier_id' => $wwftId,
        'failures' => [$cddFailure],
    ]);
    $t->status($r, 'CDD-failure opslaan', 200);
    if ($r['httpCode'] !== 200) {
        $t->ok('CDD-failure foutmelding', false, substr($r['raw'], 0, 300));
    }
    $t->ok('CDD-failure opslaan ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=cdd_failures&dossier_id=' . $wwftId);
    $t->status($r, 'CDD-failures ophalen', 200);
    $t->ok('CDD-failure UBO_CANNOT_BE_ESTABLISHED aanwezig', count($r['json']['data'] ?? []) === 1);
    $t->eq('onderzoeksstappen bewaard', count($r['json']['data'][0]['investigationSteps'] ?? []), 2);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $cddAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_cdd_failures') continue;
        $cddAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => json_decode((string)($auditRow['new_value_json'] ?? ''), true),
        ];
        break;
    }
    $t->ok('CDD-audit-snapshot bestaat', is_array($cddAudit));
    $t->eq('oude CDD-foutenlijst is leeg', $cddAudit['old'] ?? null, []);
    $auditedInvestigationSteps = json_decode((string)($cddAudit['new'][0]['investigation_steps'] ?? ''), true);
    $t->eq('CDD-audit bewaart onderzoeksstappen', count($auditedInvestigationSteps ?? []), 2);

    // 8) Screening findings: PEP-match activeert automatisch PEP_ENHANCED_CDD.
    $pepFinding = [
        'findingId' => 'SF_PEP_001',
        'type' => 'PEP_MATCH',
        'screenedAt' => date('c'),
        'screenedBy' => 'SYSTEM',
        'status' => 'CONFIRMED_MATCH',
        'details' => 'PEP-match opgevraagd via screening provider',
        'source' => 'PEP Database',
        'regulatorySource' => 'AMLR',
        'legalBasis' => 'AMLR Art. 42',
        'linkedMandatoryMeasures' => ['PEP_ENHANCED_CDD'],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'screening_findings',
        'dossier_id' => $wwftId,
        'findings' => [$pepFinding],
    ]);
    $t->status($r, 'PEP screening finding opslaan', 200);
    if ($r['httpCode'] !== 200) {
        $t->ok('PEP finding foutmelding', false, substr($r['raw'], 0, 300));
    }
    $t->ok('PEP finding opslaan ok', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $screeningAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_screening_findings') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (!is_array($newValues) || !isset($newValues['findings'])) continue;
        $screeningAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValues,
        ];
        break;
    }
    $t->ok('screening-audit-snapshot bestaat', is_array($screeningAudit));
    $t->ok('oude screeninglijst bevat eerdere bevestigde PEP', is_array($screeningAudit['old']['findings'] ?? null)
        && count($screeningAudit['old']['findings']) === 1
        && ($screeningAudit['old']['findings'][0]['type'] ?? '') === 'PEP_MATCH');
    $t->eq('screening-audit bewaart PEP-finding', $screeningAudit['new']['findings'][0]['type'] ?? null, 'PEP_MATCH');
    $t->eq('screening-audit behoudt afgeronde afgeleide maatregel', $screeningAudit['new']['mandatory_measures'][0]['status'] ?? null, 'COMPLETED');

    $r = $admin->request('GET', '/api/wwft.php?action=mandatory_measures&dossier_id=' . $wwftId);
    $t->status($r, 'maatregelen na PEP finding', 200);
    $t->ok('PEP_ENHANCED_CDD automatisch geactiveerd', count(array_filter($r['json']['data'] ?? [], fn($m) => $m['measureId'] === 'PEP_ENHANCED_CDD')) === 1);

    $syntheticSuspicion = [
        'suspicionId' => 'STR_TEST_METADATA_ONLY',
        'type' => 'ML_SUSPICION',
        'description' => '',
        'detectedAt' => date('Y-m-d H:i:s'),
        'detectedBy' => 1,
        'status' => 'REPORTED',
        'strReportedAt' => date('Y-m-d H:i:s'),
        'strReference' => 'TEST-ONLY-REF',
        'legalBasis' => 'AMLR Art. 69',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'suspicions',
        'dossier_id' => $wwftId,
        'suspicions' => [$syntheticSuspicion],
    ]);
    $t->status($r, 'synthetische meldmetadata opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $suspicionAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_suspicions') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (!is_array($newValues) || !isset($newValues[0]['suspicion_id'])) continue;
        $suspicionAudit = $newValues[0];
        break;
    }
    $t->ok('verdenkingsaudit-snapshot bestaat', is_array($suspicionAudit));
    $t->eq('verdenkingsaudit bewaart meldreferentie', $suspicionAudit['str_reference'] ?? null, 'TEST-ONLY-REF');
    $t->ok('verdenkingsaudit slaat geen beschrijving op', !array_key_exists('description', $suspicionAudit ?? []));

    // 9) UBO-structuur: opslaan en ophalen.
    $uboStructure = [
        'nodes' => [
            ['id' => 'Test BV', 'type' => 'ENTITY', 'name' => 'Test BV', 'isUbo' => false, 'dataQuality' => 'UNVERIFIED'],
            ['id' => 'Jan Jansen', 'type' => 'PERSON', 'name' => 'Jan Jansen', 'isUbo' => true, 'ownershipPct' => 60, 'controlPct' => 0, 'controlType' => 'SHARES', 'dataQuality' => 'UNVERIFIED', 'nationality' => 'NL'],
        ],
        'edges' => [
            ['from' => 'Test BV', 'to' => 'Jan Jansen', 'ownershipPct' => 60, 'controlPct' => 0, 'controlType' => 'SHARES'],
        ],
        'rootNodeId' => 'Test BV',
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_structure',
        'dossier_id' => $wwftId,
        'client_id' => $wwftClientId,
        'nodes' => $uboStructure['nodes'],
        'edges' => $uboStructure['edges'],
        'rootNodeId' => $uboStructure['rootNodeId'],
        'assessment' => [
            'uboIdentified' => true,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'SENIOR_OFFICIAL_DESIGNATED',
            'legalBasis' => ['AMLR Art. 51-60', 'AMLR Art. 57'],
        ],
    ]);
    $t->status($r, 'UBO-structuur opslaan', 200);
    $t->ok('UBO-structuur opslaan ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=ubo_structure&dossier_id=' . $wwftId);
    $t->status($r, 'UBO-structuur ophalen', 200);
    $t->ok('UBO-structuur bevat 2 nodes', count($r['json']['data']['nodes_json'] ?? []) === 2);
    $t->ok('UBO Jan Jansen geïdentificeerd', in_array('Jan Jansen', array_column($r['json']['data']['nodes_json'] ?? [], 'name'), true));
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $initialUboAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_ubo_structure') continue;
        $initialUboAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => json_decode((string)($auditRow['new_value_json'] ?? ''), true),
        ];
        break;
    }
    $t->ok('initieel UBO-audit-snapshot bestaat', is_array($initialUboAudit));
    $t->ok('initiële UBO-audit heeft expliciet geen voorganger', is_array($initialUboAudit) && array_key_exists('old', $initialUboAudit) && $initialUboAudit['old'] === null);
    $t->eq('initiële UBO-audit bevat volledige nodegraaf', count($initialUboAudit['new']['nodes'] ?? []), 2);

    $uboStructure['nodes'][1]['nationality'] = 'BE';
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_structure',
        'dossier_id' => $wwftId,
        'client_id' => $wwftClientId,
        'nodes' => $uboStructure['nodes'],
        'edges' => $uboStructure['edges'],
        'rootNodeId' => $uboStructure['rootNodeId'],
        'assessment' => [
            'uboIdentified' => true,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'SENIOR_OFFICIAL_DESIGNATED',
            'legalBasis' => ['AMLR Art. 51-60', 'AMLR Art. 57'],
        ],
    ]);
    $t->status($r, 'UBO-node wijzigen en nieuwe graaf opslaan', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $wwftId);
    $uboUpdateAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_ubo_structure') continue;
        $newValues = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (($newValues['nodes'][1]['nationality'] ?? '') !== 'BE') continue;
        $uboUpdateAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValues,
        ];
        break;
    }
    $t->ok('UBO-vervangingssnapshot bestaat', is_array($uboUpdateAudit));
    $t->eq('oude UBO-nodewaarde vastgelegd', $uboUpdateAudit['old']['nodes'][1]['nationality'] ?? null, 'NL');
    $t->eq('nieuwe UBO-nodewaarde vastgelegd', $uboUpdateAudit['new']['nodes'][1]['nationality'] ?? null, 'BE');

    // Eenmanszaken hebben geen UBO-structuur: beide rechtsvormroutes moeten een
    // bestaande graaf laten oplossen voordat de rechtsvorm kan wijzigen.
    $soleClientName = "WWFT Eenmanszaak $stamp";
    $soleClientNumber = 'EZ-' . substr($stamp, -12);
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => $soleClientName,
        'client_number' => $soleClientNumber,
        'birthdate' => '1985-03-14',
        'legal_form' => 'bv',
        'force' => true,
    ]);
    $t->ok('UBO-policy testclient aanmaken', ($r['json']['ok'] ?? null) === true);
    $soleClientId = (int)($r['json']['data']['id'] ?? 0);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'create',
        'client_id' => $soleClientId,
        'legal_form' => 'bv',
    ]);
    $t->status($r, 'UBO-policy testdossier aanmaken', 200);
    $soleDossierId = (int)($r['json']['data']['id'] ?? 0);
    $legacyUbo = [
        'nodes' => [
            ['id' => 'E2E BV', 'type' => 'ENTITY', 'name' => 'E2E BV', 'isUbo' => false],
            ['id' => 'E2E eigenaar', 'type' => 'PERSON', 'name' => 'E2E eigenaar', 'isUbo' => true],
        ],
        'edges' => [
            ['from' => 'E2E BV', 'to' => 'E2E eigenaar', 'ownershipPct' => 100, 'controlPct' => 0, 'controlType' => 'SHARES'],
        ],
        'rootNodeId' => 'E2E BV',
        'assessment' => [
            'uboIdentified' => true,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'SENIOR_OFFICIAL_DESIGNATED',
            'legalBasis' => ['AMLR Art. 51-60'],
        ],
    ];
    $r = $admin->request('POST', '/api/wwft.php', array_merge($legacyUbo, [
        'action' => 'ubo_structure',
        'dossier_id' => $soleDossierId,
        'client_id' => $soleClientId,
    ]));
    $t->status($r, 'UBO-structuur opslaan voor rechtspersoon', 200);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $soleDossierId, ['legal_form' => 'eenmanszaak']);
    $t->status($r, 'dossierrechtsvorm naar eenmanszaak met UBO-graaf blokkeren', 409);
    $r = $admin->request('PUT', '/api/clients.php?id=' . $soleClientId, [
        'name' => $soleClientName,
        'client_number' => $soleClientNumber,
        'birthdate' => '1985-03-14',
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'klantrechtsvorm naar eenmanszaak met UBO-graaf blokkeren', 409);

    $emptyUbo = [
        'nodes' => [],
        'edges' => [],
        'rootNodeId' => '',
        'assessment' => [
            'uboIdentified' => false,
            'gaps' => [],
            'complexStructure' => false,
            'determinationStatus' => 'NOT_INVESTIGATED',
            'legalBasis' => [],
        ],
    ];
    $r = $admin->request('POST', '/api/wwft.php', array_merge($emptyUbo, [
        'action' => 'ubo_structure',
        'dossier_id' => $soleDossierId,
        'client_id' => $soleClientId,
    ]));
    $t->status($r, 'bestaande UBO-graaf expliciet en auditbaar leegmaken', 200);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $soleDossierId);
    $clearedUboAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_ubo_structure') continue;
        $newValue = json_decode((string)($auditRow['new_value_json'] ?? ''), true);
        if (($newValue['nodes'] ?? null) !== []) continue;
        $clearedUboAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => $newValue,
        ];
        break;
    }
    $t->ok('lege UBO-graaf bewaart oude gegevens in audit-snapshot', is_array($clearedUboAudit)
        && count($clearedUboAudit['old']['nodes'] ?? []) === 2
        && ($clearedUboAudit['new']['nodes'] ?? null) === []);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $soleDossierId, ['legal_form' => 'eenmanszaak']);
    $t->status($r, 'dossierrechtsvorm na leegmaken wijzigen', 200);
    $r = $admin->request('PUT', '/api/clients.php?id=' . $soleClientId, [
        'name' => $soleClientName,
        'client_number' => $soleClientNumber,
        'birthdate' => '1985-03-14',
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'klantrechtsvorm na leegmaken wijzigen', 200);
    $r = $admin->request('POST', '/api/wwft.php', array_merge($legacyUbo, [
        'action' => 'ubo_structure',
        'dossier_id' => $soleDossierId,
        'client_id' => $soleClientId,
    ]));
    $t->status($r, 'nieuwe UBO-structuur voor eenmanszaak blokkeren', 409);

    // 9b) UBO-registercontrole (art. 4 lid 2, 10c): vastleggen, ophalen en de
    //     gate. Eén record per dossier; opslag vervangt de vorige stand.
    //     Een vers dossier zonder controle geeft null terug.
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT Register $stamp",
        'client_number' => 'RG-' . substr($stamp, -10),
        'birthdate' => '1985-03-14',
        'force' => true,
    ]);
    $regClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('register-testklant aanmaken', $regClientId > 0);
    $r = $admin->request('POST', '/api/wwft.php', ['action' => 'create', 'client_id' => $regClientId]);
    $regDossierId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('register-testdossier aanmaken', $regDossierId > 0);

    $r = $admin->request('GET', '/api/wwft.php?action=ubo_register_check&dossier_id=' . $regDossierId);
    $t->status($r, 'UBO-registercontrole ophalen', 200);
    $t->ok('UBO-registercontrole ontbreekt aanvankelijk', ($r['json']['data'] ?? null) === null);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_register_check',
        'dossier_id' => $regDossierId,
        'method' => 'uittreksel',
        'checked_at' => '2026-10-01',
        'source' => 'Uittreksel via de cliënt',
        'outcome' => 'match',
    ]);
    $t->status($r, 'UBO-registercontrole opslaan', 200);
    $t->ok('UBO-registercontrole krijgt een id', ($r['json']['data']['id'] ?? 0) > 0);

    $r = $f5Worker->request('POST', '/api/wwft.php', [
        'action' => 'ubo_register_check',
        'dossier_id' => $regDossierId,
        'method' => 'raadpleging',
        'outcome' => 'match',
    ]);
    $t->status($r, 'UBO-registercontrole als medewerker opslaan', 200);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_register_check',
        'dossier_id' => $regDossierId,
        'method' => 'onbekend',
        'outcome' => 'match',
    ]);
    $t->status($r, 'UBO-registercontrole met onbekende wijze geweigerd', 400);

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_register_check',
        'dossier_id' => $regDossierId,
        'method' => 'raadpleging',
        'outcome' => 'discrepancy',
        'discrepancy_details' => 'Naam wijkt af van eigen onderzoek.',
    ]);
    $t->status($r, 'discrepantie zonder terugmelding geweigerd', 400);
    $t->matches('terugmeldplicht genoemd', (string)($r['json']['error'] ?? ''), '/terugmeld/i');

    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'ubo_register_check',
        'dossier_id' => $regDossierId,
        'method' => 'raadpleging',
        'outcome' => 'discrepancy',
        'discrepancy_details' => 'Naam wijkt af van eigen onderzoek.',
        'reported_to_kvk_at' => '2026-10-05',
        'kvk_reference' => 'KVK-2026-001',
    ]);
    $t->status($r, 'discrepantie met terugmelding opslaan', 200);

    $r = $admin->request('GET', '/api/wwft.php?action=ubo_register_check&dossier_id=' . $regDossierId);
    $check = $r['json']['data'] ?? [];
    $t->eq('registercontrole toont discrepantie', $check['outcome'] ?? null, 'discrepancy');
    $t->eq('registercontrole toont terugmelding', $check['reported_to_kvk_at'] ?? null, '2026-10-05');

    // 10) RegulatoryContext wordt bij opslaan geregistreerd (wordt getriggerd door detail-save in UI,
    //     hier testen we de GET/POST direct).
    $regContext = [
        'framework' => 'WWFT',
        'assessmentDate' => date('Y-m-d'),
        'applicableRulesetVersion' => 'WWFT-2023',
        'applicableArticles' => ['Art. 3', 'Art. 4', 'Art. 5', 'Art. 6', 'Art. 13', 'Art. 14', 'Art. 15', 'Art. 16', 'Art. 17', 'Art. 18', 'Art. 19', 'Art. 20', 'Art. 21', 'Art. 22', 'Art. 23', 'Art. 24', 'Art. 25', 'Art. 26', 'Art. 27', 'Art. 28', 'Art. 29', 'Art. 30', 'Art. 31', 'Art. 32', 'Art. 33', 'Art. 34', 'Art. 35', 'Art. 36', 'Art. 37', 'Art. 38', 'Art. 39', 'Art. 40', 'Art. 41', 'Art. 42', 'Art. 43', 'Art. 44', 'Art. 45', 'Art. 46', 'Art. 47', 'Art. 48', 'Art. 49', 'Art. 50', 'Art. 51', 'Art. 52', 'Art. 53', 'Art. 54', 'Art. 55', 'Art. 56', 'Art. 57', 'Art. 58', 'Art. 59', 'Art. 60', 'Art. 61', 'Art. 62', 'Art. 63', 'Art. 64', 'Art. 65', 'Art. 66', 'Art. 67', 'Art. 68', 'Art. 69', 'Art. 70', 'Art. 71', 'Art. 72', 'Art. 73', 'Art. 74', 'Art. 75', 'Art. 76', 'Art. 77', 'Art. 78', 'Art. 79', 'Art. 80', 'Art. 81', 'Art. 82', 'Art. 83', 'Art. 84', 'Art. 85', 'Art. 86', 'Art. 87', 'Art. 88', 'Art. 89', 'Art. 90', 'Art. 91', 'Art. 92', 'Art. 93', 'Art. 94', 'Art. 95', 'Art. 96', 'Art. 97', 'Art. 98', 'Art. 99', 'Art. 100'],
    ];
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'regulatory_context',
        'dossier_id' => $wwftId,
        'context' => $regContext,
    ]);
    $t->status($r, 'RegulatoryContext opslaan', 200);
    $t->ok('RegulatoryContext opslaan ok', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/wwft.php?action=regulatory_context&dossier_id=' . $wwftId);
    $t->status($r, 'RegulatoryContext ophalen', 200);
    $t->eq('framework WWFT', $r['json']['data']['framework'] ?? null, 'WWFT');
    $t->ok('applicableArticles aanwezig', is_array($r['json']['data']['applicable_articles'] ?? null) && count($r['json']['data']['applicable_articles']) > 0);

    // Testmedewerker weer opruimen; het dossier houdt handler_id via ON DELETE/SET NULL vast,
    // dus de opruiming mag de dossier-asserties hierboven niet terugdraaien.
    $r = $admin->request('DELETE', '/api/users.php?id=' . $wwftWorkerId);
    $t->ok('wwft-testmedewerker opruimen', ($r['json']['ok'] ?? null) === true);


    $ctx->absorb(get_defined_vars());
}

/**
 * Dossierteam: handler_id/reviewer_id -> team (camelCase)
 */
function section_dossierteam_handler_id_reviewer_id_team_(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Dossierteam: handler_id/reviewer_id -> team (camelCase) ----------
    // Gebruikt de vaste seed-accounts uit de setup: 1 = admin, 2 = medewerker.
    [, $ti] = $freshDossier(8);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $ti);
    $d = $r['json']['data'] ?? [];
    // Bij aanmaak is de ingelogde gebruiker automatisch de behandelaar.
    $t->eq('nieuw dossier krijgt de aanmaker als handler_id', $d['handler_id'] ?? null, 1);
    $t->eq('nieuw dossier heeft direct een team', $d['team']['handlerId'] ?? null, 1);
    $t->ok('team zonder reviewer heeft geen reviewerId', !array_key_exists('reviewerId', $d['team'] ?? []));

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['handler_id' => 2]);
    $t->eq('PUT handler_id = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $ti);
    $team = $r['json']['data']['team'] ?? null;
    $t->eq('team.handlerId na herverdeling', $team['handlerId'] ?? null, 2);
    $t->ok('team zonder reviewer heeft geen reviewerId', !array_key_exists('reviewerId', $team ?? []));

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['reviewer_id' => 1]);
    $t->eq('PUT reviewer_id = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $ti);
    $team = $r['json']['data']['team'] ?? null;
    $t->eq('team.reviewerId na toewijzing', $team['reviewerId'] ?? null, 1);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['reviewer_id' => 2]);
    $t->eq('reviewer == handler wordt geweigerd', $r['httpCode'], 400);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $ti, ['handler_id' => null]);
    $t->eq('handler wissen wordt geweigerd', $r['httpCode'], 400);

    // De lijstweergave levert hetzelfde teamcontract.
    // De lijst is gepagineerd en bevat alle dossiers in de database. Op een
    // vervuilde testdatabase valt dit verse dossier buiten pagina 1, dus we
    // lopen de pagina's door tot we het gezochte id tegenkomen.
    $r = $admin->request('GET', '/api/wwft.php?action=list&page=1&page_size=200');
    $listTeam = null;
    $listPages = (int)($r['json']['data']['pagination']['total_pages'] ?? 1);
    for ($page = 1; $page <= max(1, $listPages) && $listTeam === null; $page++) {
        if ($page > 1) {
            $r = $admin->request('GET', '/api/wwft.php?action=list&page=' . $page . '&page_size=200');
        }
        foreach (($r['json']['data']['data'] ?? []) as $row) {
            if ((int)($row['id'] ?? 0) === $ti) { $listTeam = $row['team'] ?? null; break; }
        }
    }
    $t->eq('lijst levert team.handlerId', $listTeam['handlerId'] ?? null, 2);


    $ctx->absorb(get_defined_vars());
}

/**
 * Risicofactoren: canonical tabel i.p.v. alleen legacy JSON
 */
function section_risicofactoren_canonical_tabel_i_p_v_all(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Risicofactoren: canonical tabel i.p.v. alleen legacy JSON ----------
    [, $ri] = $freshDossier(8);
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'risk_factors',
        'dossier_id' => $ri,
        'factors' => [[
            'factorId' => 'RF_PEP', 'category' => 'CUSTOMER', 'code' => 'pep',
            'label' => 'Klant of UBO is een PEP', 'impact' => 'HIGHER',
            'source' => 'SCREENING', 'legalBasis' => 'AMLR Art. 42', 'version' => '1.0',
        ]],
    ]);
    $t->eq('POST risk_factors = 200', $r['httpCode'], 200);
    $t->eq('POST risk_factors meldt 1 factor', $r['json']['data']['count'] ?? null, 1);

    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $ri);
    $rows = $r['json']['data'] ?? [];
    $t->eq('canonical tabel levert 1 factor terug', count($rows), 1);
    $t->eq('risk factor camelCase code', $rows[0]['code'] ?? null, 'pep');
    $t->eq('risk factor camelCase factorId', $rows[0]['factorId'] ?? null, 'RF_PEP');
    $t->eq('risk factor camelCase legalBasis', $rows[0]['legalBasis'] ?? null, 'AMLR Art. 42');
    $t->ok('risk factor heeft geen snake_case leakage', !array_key_exists('factor_id', $rows[0] ?? []));
    $t->eq('assessedBy valt terug op de ingelogde gebruiker', $rows[0]['assessedBy'] ?? null, 1);
    $r = $admin->request('GET', '/api/wwft.php?action=audit_trail&dossier_id=' . $ri);
    $factorAudit = null;
    foreach (($r['json']['data'] ?? []) as $auditRow) {
        if (($auditRow['entity'] ?? '') !== 'wwft_risk_factors') continue;
        $factorAudit = [
            'old' => json_decode((string)($auditRow['old_value_json'] ?? ''), true),
            'new' => json_decode((string)($auditRow['new_value_json'] ?? ''), true),
        ];
        break;
    }
    $t->ok('riskfactor-audit-snapshot bestaat', is_array($factorAudit));
    $t->eq('oude risicofactorlijst vastgelegd', $factorAudit['old'] ?? null, []);
    $t->eq('nieuwe risicofactorlijst volledig vastgelegd', count($factorAudit['new'] ?? []), 1);

    // Het endpoint is een volledige vervanger: leegmaken mag geen rest laten.
    $r = $admin->request('POST', '/api/wwft.php', [
        'action' => 'risk_factors', 'dossier_id' => $ri, 'factors' => [],
    ]);
    $t->eq('POST lege factors = 200', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=risk_factors&dossier_id=' . $ri);
    $t->eq('canonical tabel is leeg na vervangen', count($r['json']['data'] ?? []), 0);


    $ctx->absorb(get_defined_vars());
}

/**
 * Inhouds-gate: een dossier mag niet leeg goedgekeurd worden
 */
function section_inhouds_gate_een_dossier_mag_niet_leeg_g(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Inhouds-gate: een dossier mag niet leeg goedgekeurd worden ----------
    // Regressie op de bevinding dat een dossier van aanmaak tot 'goedgekeurd'
    // kon lopen met een lege conclusie, zonder doel van de relatie en zonder
    // enige stapnotitie. De fixture levert de dossierinhoud; hieronder wordt
    // alleen de stapvastlegging en het KvK-nummer zelf beproefd.
    $t->section('Inhouds-gate goedgekeurd');

    // 1. Acht stappen 'gereed' zonder notitie en zonder dossierverwijwijzing.
    [, $cg1] = $freshDossier(0);
    $emptySteps = [];
    for ($n = 1; $n <= 8; $n++) {
        // Alleen een map: die wordt door de UI voorgeselecteerd en telt niet als vastlegging.
        $emptySteps[] = ['step_number' => $n, 'status' => 'gereed', 'reference_folder' => 'P0 - WWFT'];
    }
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg1, [
        'steps' => $emptySteps,
        'dossier_status' => 'goedgekeurd',
    ]);
    $t->ok('stappen zonder vastlegging worden geweigerd', ($r['json']['ok'] ?? null) !== true);
    $t->matches(
        'foutmelding benoemt de stappen zonder vastlegging',
        (string)($r['json']['error'] ?? ''),
        '/stappen zonder vastlegging/i'
    );

    // De geweigerde mutatie mag niets hebben weggeschreven: de hele PUT zit in
    // één transactie, dus ook de stapstatus moet ongewijzigd zijn.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $cg1Data = $r['json']['data'] ?? [];
    $t->eq('geweigerde stapmutatie rolt volledig terug (status)', $cg1Data['dossier_status'] ?? null, 'nieuw');
    $stillOpen = 0;
    foreach (($cg1Data['steps'] ?? []) as $cg1Step) {
        if (($cg1Step['status'] ?? '') === 'gereed') $stillOpen++;
    }
    $t->eq('geweigerde stapmutatie rolt volledig terug (stappen open)', $stillOpen, 0);

    // 2. Na de teruggedraaide mutatie meldt de snapshot nog alle stappen als open.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot mist na terugrol alle 8 stappen', count($wf['missing_steps'] ?? []), 8);
    $t->eq('snapshot approval_ready = false na terugrol', $wf['approval_ready'] ?? null, false);

    // 3. Zelfde dossier, nu met dossierverwijzing per stap: dat volstaat.

    $detailedSteps = [];
    for ($n = 1; $n <= 8; $n++) {
        $detailedSteps[] = [
            'step_number' => $n,
            'status' => 'gereed',
            'reference_folder' => 'P0 - WWFT',
            'reference_detail' => "Dossierstuk $n in map T$n",
        ];
    }
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg1, ['steps' => $detailedSteps]);
    $t->eq('stappen met dossierverwijzing worden geaccepteerd', $r['httpCode'], 200);

    // Ook de identificatie moet vaststaan voordat de dossierinhoud volledig is.
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $t->eq(
        'snapshot approval_ready = false zonder identificatie',
        $r['json']['data']['workflow']['approval_ready'] ?? null,
        false
    );
    $r = saveIdentityVerification($admin, $cg1);
    $t->status($r, 'identiteit vastgelegd', 200);

    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg1);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = true met inhoud', $wf['approval_ready'] ?? null, true);

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg1, ['dossier_status' => 'goedgekeurd']);
    $t->eq('volledig dossier = 200 bij goedgekeurd', $r['httpCode'], 200);

    // 4. Ontbrekende dossierinhoud blokkeert goedkeuring, ook zonder open stappen.
    [, $cg2] = $freshDossier(0);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg2, [
        'purpose' => '',
        'conclusion' => '',
        'decision' => '',
    ]);
    $t->eq('dossierinhoud leegmaken lukt', $r['httpCode'], 200);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg2, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder dossierinhoud = 400', $r['httpCode'], 400);
    $emptyGateError = (string)($r['json']['error'] ?? '');
    $t->matches('foutmelding noemt het doel van de relatie', $emptyGateError, '/doel en de aard/i');
    $t->matches('foutmelding noemt de conclusie', $emptyGateError, '/conclusie/i');
    $t->matches('foutmelding noemt het besluit', $emptyGateError, '/besluit/i');

    // 5. KvK-nummer is vereist zodra de cliënt als entiteit is vastgelegd.
    // Deze test gaat uitsluitend over het KvK-nummer; de overige gates voor een
    // rechtspersoon (vertegenwoordiger-identificatie) leggen we hier vast, zodat
    // alleen het KvK-nummer de snapshot kan blokkeren. De UBO-registercontrole
    // komt al mee uit de freshDossier-fixture.
    [, $cg3] = $freshDossier(8);
    $r = saveIdentityVerification($admin, $cg3, ['role' => 'REPRESENTATIVE']);
    $t->status($r, 'vertegenwoordiger cg3 vastgelegd', 200);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg3, ['legal_form' => 'bv', 'kvk_number' => '']);
    $t->eq('rechtsvorm zonder KvK-nummer opslaan lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->matches(
        'snapshot blokkeert op het ontbrekende KvK-nummer',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/KvK-nummer/i'
    );
    $t->eq('snapshot approval_ready = false zonder KvK-nummer', $wf['approval_ready'] ?? null, false);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg3, ['dossier_status' => 'goedgekeurd']);
    $t->eq('goedgekeurd zonder KvK-nummer = 400', $r['httpCode'], 400);
    $t->matches('foutmelding noemt het KvK-nummer', (string)($r['json']['error'] ?? ''), '/KvK-nummer/i');

    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg3, ['kvk_number' => '12345678']);
    $t->eq('KvK-nummer aanvullen lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg3);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->eq('snapshot approval_ready = true na KvK-nummer', $wf['approval_ready'] ?? null, true);

    // 6. Notities blijven ook na een dossierwijziging verplicht per stap.
    [, $cg4] = $freshDossier(8);
    $r = $admin->request('PUT', '/api/wwft.php?id=' . $cg4, [
        'steps' => array_map(
            static fn(int $n): array => ['step_number' => $n, 'status' => 'gereed', 'notes' => ''],
            range(1, 8)
        ),
    ]);
    $t->eq('stapnotities leegmaken lukt', $r['httpCode'], 200);
    $r = $admin->request('GET', '/api/wwft.php?action=detail&id=' . $cg4);
    $wf = $r['json']['data']['workflow'] ?? null;
    $t->matches(
        'snapshot blokkeert op lege stapnotities',
        json_encode($wf['approval_blocked_reasons'] ?? [], JSON_UNESCAPED_UNICODE),
        '/stappen zonder vastlegging/i'
    );
    $t->eq('snapshot approval_ready = false bij lege stapnotities', $wf['approval_ready'] ?? null, false);


    $ctx->absorb(get_defined_vars());
}
