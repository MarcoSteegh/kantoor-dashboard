<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-crm.php
 *
 * CRM: klanten, taken met opmerkingen en planning.
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Clienten
 */
function section_clienten(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Clienten ----------
    $t->section('Clienten');

    $clientName = "Integratietest Klant $stamp";
    $clientNumber = 'IT-' . $stamp;

    $r = $anon->request('GET', '/api/check-client-number.php?client_number=' . urlencode($clientNumber));
    $t->status($r, 'clientnummer zonder sessie -> 401', 401);

    $r = $admin->request('GET', '/api/check-client-number.php?client_number=' . urlencode($clientNumber));
    $t->ok('clientnummer bestaat nog niet', ($r['json']['data']['exists'] ?? true) === false);

    $r = $admin->request('POST', '/api/clients.php', [
        'name' => $clientName,
        'client_number' => $clientNumber,
        'birthdate' => '1990-05-01',
        'legal_form' => 'eenmanszaak',
    ]);
    $t->status($r, 'client aanmaken', 200);
    $t->ok('client aanmaken ok', ($r['json']['ok'] ?? null) === true);
    $clientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('client id > 0', $clientId > 0);

    $r = $admin->request('POST', '/api/clients.php', ['name' => $clientName . ' 2', 'client_number' => $clientNumber]);
    $t->ok('duplicaat clientnummer -> error', ($r['json']['ok'] ?? null) === false);
    $t->matches('duplicaat melding', (string)($r['json']['error'] ?? ''), '/Klantnummer bestaat al/');

    $r = $admin->request('POST', '/api/clients.php', ['name' => $clientName]);
    $t->ok('vergelijkbare klant -> similar_clients', isset($r['json']['data']['similar_clients']));

    $r = $admin->request('POST', '/api/clients.php', ['name' => $clientName, 'force' => true]);
    $t->ok('client met force aanmaken', ($r['json']['ok'] ?? null) === true);

    // Contactpersonen: een ongeldige e-mail of niet-lijst mag geen (half) klantrecord achterlaten.
    $badContactsName = $clientName . ' BadContacts';
    $r = $admin->request('POST', '/api/clients.php', ['name' => $badContactsName, 'force' => true, 'contacts' => ['geen-object']]);
    $t->ok('contact als string -> error', ($r['json']['ok'] ?? null) === false);
    $r = $admin->request('GET', '/api/clients.php?search=' . urlencode($badContactsName));
    $t->ok('ongeldig contact laat geen klant achter', count($r['json']['data'] ?? []) === 0);
    $r = $admin->request('POST', '/api/clients.php', ['name' => $badContactsName, 'force' => true, 'contacts' => [['name' => 'A', 'email' => 'niet-geldig']]]);
    $t->ok('ongeldig contact-e-mail -> error', ($r['json']['ok'] ?? null) === false);
    $r = $admin->request('GET', '/api/clients.php?search=' . urlencode($badContactsName));
    $t->ok('ongeldig e-mail laat geen klant achter', count($r['json']['data'] ?? []) === 0);

    // Zoek op het unieke klantnummer, niet op de naam: de zoekendpoint
    // begrenst op 50 resultaten gesorteerd op naam, waardoor opeenvolgende
    // testruns met een vergelijkbare naam de verse klant eruit duwden.
    $r = $admin->request('GET', '/api/clients.php?search=' . urlencode($clientNumber));
    $t->status($r, 'clients zoeken', 200);
    $found = array_filter($r['json']['data'] ?? [], static fn($c) => ($c['client_number'] ?? null) === $clientNumber);
    $t->ok('client in zoekresultaten', count($found) >= 1);

    $r = $admin->request('PUT', '/api/clients.php?id=' . $clientId, ['name' => $clientName . ' Gewijzigd', 'client_number' => $clientNumber]);
    $t->ok('client bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/check-client-number.php?client_number=' . urlencode($clientNumber));
    $t->ok('clientnummer bestaat nu', ($r['json']['data']['exists'] ?? false) === true);


    $ctx->absorb(get_defined_vars());
}

/**
 * Taken + opmerkingen
 */
function section_taken_opmerkingen(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Taken + opmerkingen ----------
    $t->section('Taken & opmerkingen');

    $deadline = date('Y-m-d', strtotime('+30 days'));
    $taskTitle = "Integratietaak $stamp";

    $r = $admin->request('POST', '/api/tasks.php', [
        'title' => $taskTitle,
        'status' => 'In voorbereiding',
        'deadline' => $deadline,
        'notes' => 'testnoot',
    ]);
    $t->status($r, 'taak aanmaken', 200);
    $taskId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('taak id > 0', $taskId > 0);
    $t->eq('taak status', $r['json']['data']['status'] ?? null, 'In voorbereiding');

    $r = $admin->request('POST', '/api/tasks.php', ['title' => 'x', 'status' => 'Bogus', 'deadline' => $deadline]);
    $t->ok('ongeldige status -> error', ($r['json']['ok'] ?? null) === false);
    $t->matches('status-validatie', (string)($r['json']['error'] ?? ''), '/Status moet een van/');

    $r = $admin->request('GET', '/api/tasks.php?page=1&limit=5');
    $t->ok('taken-lijst ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('taken total >= 1', ($r['json']['total'] ?? 0) >= 1);
    $t->ok('taak in lijst', in_array($taskId, array_column($r['json']['data'] ?? [], 'id'), true));

    $r = $admin->request('PUT', '/api/tasks.php?id=' . $taskId, ['status' => 'Afgerond']);
    $t->ok('taak bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('DELETE', '/api/tasks.php?id=' . $taskId);
    $t->ok('taak verwijderen', ($r['json']['ok'] ?? null) === true);


    $ctx->absorb(get_defined_vars());
}

/**
 * Planning
 */
function section_planning(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Planning ----------
    $t->section('Planning');

    $year = (int)date('Y') + 1;

    $r = $admin->request('POST', '/api/clients.php', ['name' => "Planning Klant $stamp", 'legal_form' => 'eenmanszaak', 'force' => true]);
    $t->ok('planning-klant aanmaken', ($r['json']['ok'] ?? null) === true);
    $planningClientId = (int)($r['json']['data']['id'] ?? 0);

    $r = $admin->request('POST', '/api/planning.php', [
        'client_id' => $planningClientId,
        'year' => $year,
        'type' => 'ib',
        'deadline' => "$year-05-01",
        'status' => 'open',
    ]);
    $t->ok('planningitem aanmaken', ($r['json']['ok'] ?? null) === true);
    $planningId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('planning id > 0', $planningId > 0);

    $r = $admin->request('POST', '/api/planning.php', [
        'client_id' => $planningClientId,
        'year' => $year,
        'type' => 'ib',
        'deadline' => "$year-05-01",
        'status' => 'open',
    ]);
    $t->ok('duplicaat planningitem -> error', ($r['json']['ok'] ?? null) === false);
    $t->matches('duplicaat planning melding', (string)($r['json']['error'] ?? ''), '/bestaat al een planningitem/');

    $r = $admin->request('GET', "/api/planning.php?action=list&year=$year");
    $t->ok('planning-lijst ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('planningitem in lijst', in_array($planningId, array_column($r['json']['data'] ?? [], 'id'), true));

    $r = $admin->request('PUT', "/api/planning.php?id=$planningId", ['status' => 'gereed']);
    $t->ok('planningitem bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('POST', '/api/clients.php', ['name' => "Batch Klant $stamp", 'legal_form' => 'eenmanszaak', 'force' => true]);
    $t->ok('batch-klant aanmaken', ($r['json']['ok'] ?? null) === true);
    $batchClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('batch-klant id > 0', $batchClientId > 0);

    $r = $admin->request('POST', '/api/planning.php', ['action' => 'batch_preview', 'year' => $year, 'types' => ['ib']]);
    $t->ok('batch preview ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('batch preview created >= 1', ($r['json']['data']['created'] ?? 0) >= 1);

    $r = $admin->request('POST', '/api/planning.php', ['action' => 'batch_create', 'year' => $year, 'types' => ['ib']]);
    $t->ok('batch create ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('batch create levert ids', is_array($r['json']['data']['ids'] ?? null));

    if ($batchClientId > 0) {
        // Enkel item zonder deadline -> fiscale standaarddeadline
        $r = $admin->request('POST', '/api/planning.php', [
            'client_id' => $batchClientId, 'year' => 2026, 'type' => 'btw_q4',
        ]);
        $t->ok('planningitem zonder deadline ok', ($r['json']['ok'] ?? null) === true);
        $q4Id = (int)($r['json']['data']['id'] ?? 0);

        // Alle jaren van één klant (zonder year-parameter)
        $r = $admin->request('GET', "/api/planning.php?action=list&client_id=$batchClientId");
        $t->ok('planning per klant zonder jaar ok', ($r['json']['ok'] ?? null) === true);
        $q4Rows = array_values(array_filter($r['json']['data'] ?? [], fn($i) => (int)($i['id'] ?? 0) === $q4Id));
        $t->ok('btw_q4 2026 standaarddeadline 31-01-2027', ($q4Rows[0]['deadline'] ?? '') === '2027-01-31');

        // BTW-reeks voor 2027 volgens clients.btw_regime (eenmanszaak -> kwartaal)
        $seriesBody = [
            'action' => 'batch_preview', 'client_id' => $batchClientId, 'year' => 2027,
            'types' => [], 'btw_regime' => 'client',
        ];
        $r = $admin->request('POST', '/api/planning.php', $seriesBody);
        $t->ok('btw-reeks preview ok', ($r['json']['ok'] ?? null) === true);
        $t->ok('btw-reeks preview 4 kwartalen', ($r['json']['data']['created'] ?? 0) === 4);
        $previewDeadlines = array_column($r['json']['data']['rows'] ?? [], 4);
        $t->ok('btw-reeks preview fiscale deadlines', in_array('2027-04-30', $previewDeadlines, true)
            && in_array('2027-07-31', $previewDeadlines, true)
            && in_array('2027-10-31', $previewDeadlines, true)
            && in_array('2028-01-31', $previewDeadlines, true));

        $r = $admin->request('POST', '/api/planning.php', array_merge($seriesBody, ['action' => 'batch_create']));
        $t->ok('btw-reeks create ok', ($r['json']['ok'] ?? null) === true);
        $t->ok('btw-reeks create 4 items', ($r['json']['data']['created'] ?? 0) === 4);

        // Optioneel herstel van een afwijkende deadline
        $r = $admin->request('GET', "/api/planning.php?action=list&client_id=$batchClientId");
        $q1Row = null;
        foreach ($r['json']['data'] ?? [] as $row) {
            if (($row['type'] ?? '') === 'btw_q1' && (int)($row['year'] ?? 0) === 2027) {
                $q1Row = $row;
                break;
            }
        }
        $t->ok('btw_q1 2027 gevonden', $q1Row !== null);
        if ($q1Row !== null) {
            $r = $admin->request('PUT', '/api/planning.php?id=' . (int)$q1Row['id'], ['deadline' => '2027-05-15']);
            $t->ok('afwijkende deadline zetten', ($r['json']['ok'] ?? null) === true);

            $r = $admin->request('POST', '/api/planning.php', array_merge($seriesBody, ['update_btw_deadlines' => true]));
            $t->ok('deadline-herstel preview 1 update', ($r['json']['data']['updated'] ?? 0) === 1 && ($r['json']['data']['created'] ?? 0) === 0);
            $r = $admin->request('POST', '/api/planning.php', array_merge($seriesBody, ['action' => 'batch_create', 'update_btw_deadlines' => true]));
            $t->ok('deadline-herstel create 1 update', ($r['json']['data']['updated'] ?? 0) === 1);
            $r = $admin->request('GET', "/api/planning.php?action=list&client_id=$batchClientId");
            $q1After = null;
            foreach ($r['json']['data'] ?? [] as $row) {
                if (($row['type'] ?? '') === 'btw_q1' && (int)($row['year'] ?? 0) === 2027) {
                    $q1After = $row;
                    break;
                }
            }
            $t->ok('btw_q1 deadline hersteld naar 30-04-2027', ($q1After['deadline'] ?? '') === '2027-04-30');
        }
    }

    $r = $admin->request('DELETE', "/api/planning.php?id=$planningId");
    $t->ok('planningitem verwijderen', ($r['json']['ok'] ?? null) === true);

    if ($batchClientId > 0) {
        $r = $admin->request('DELETE', '/api/clients.php?id=' . $batchClientId);
        $t->ok('batch-klant opruimen', ($r['json']['ok'] ?? null) === true);
    }


    $ctx->absorb(get_defined_vars());
}
