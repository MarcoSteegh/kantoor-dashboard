<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-news.php
 *
 * Dashboard-nieuws ("Nieuw voor jou"): taken en planningitems die aan de
 * ingelogde gebruiker zijn toegewezen of voor hem zijn gewijzigd sinds zijn
 * vorige dashboardbezoek. Lezen markeert tegelijk als gezien.
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Dashboard-nieuws (Nieuw voor jou)
 */
function section_dashboard_nieuws(TestContext $ctx): void
{
    extract($ctx->bind());

    $t->section('Dashboard-nieuws (Nieuw voor jou)');

    // Eigen verse medewerker: andere worker-sessies zijn tegen het eind van de
    // suite geesten (de F5-gebruiker wordt na zijn tests weer verwijderd),
    // terwijl toewijzingen een bestaande gebruiker eisen (FK).
    $newsWorkerName = 'Nieuwsmedewerker' . $stamp;
    $admin->request('POST', '/api/users.php', ['name' => $newsWorkerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $newsWorker = new ApiClient($baseUrl);
    $r = $newsWorker->login($newsWorkerName, 'Wachtwoord123!');
    $t->ok('F-news medewerker kan inloggen', ($r['json']['ok'] ?? null) === true);
    $me = $newsWorker->request('GET', '/api/me.php');
    $workerId = (int)($me['json']['user']['id'] ?? 0);
    $t->ok('F-news medewerker-id bekend', $workerId > 0);

    // Taak aan de medewerker toewijzen (als beheerder).
    $deadline = date('Y-m-d', strtotime('+3 days'));
    $newsTitle = "Nieuwstaak $stamp";
    $r = $admin->request('POST', '/api/tasks.php', [
        'title' => $newsTitle,
        'status' => 'In voorbereiding',
        'deadline' => $deadline,
        'user_id' => $workerId,
    ]);
    $t->status($r, 'F-news taak toewijzen', 200);
    $newsTaskId = (int)($r['json']['data']['id'] ?? 0);

    // Planningitem aan de medewerker toewijzen (heeft een klant nodig).
    $r = $admin->request('POST', '/api/clients.php', [
        'name' => "WWFT nieuws $stamp",
        'client_number' => 'NW' . substr($stamp, -10),
        'birthdate' => '1990-05-05',
        'force' => true,
    ]);
    $newsClientId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('F-news fixtureklant aangemaakt', $newsClientId > 0);
    $r = $admin->request('POST', '/api/planning.php', [
        'client_id' => $newsClientId,
        'year' => (int)date('Y'),
        'type' => 'ib',
        'user_id' => $workerId,
        'deadline' => $deadline,
        'status' => 'open',
    ]);
    $t->status($r, 'F-news planningitem toewijzen', 200);
    $newsPlanningId = (int)($r['json']['data']['id'] ?? 0);

    // Eerste bezoek: de medewerker ziet beide items.
    $r = $newsWorker->request('GET', '/api/news.php');
    $t->status($r, 'F-news eerste bezoek lukt', 200);
    $items = $r['json']['data']['items'] ?? [];
    $t->ok('F-news levert een lijst', is_array($items));
    $byKind = [];
    foreach ($items as $item) {
        $byKind[$item['kind'] ?? ''] = $item;
    }
    $t->ok('F-news taak gezien', isset($byKind['task']));
    $t->ok('F-news planning gezien', isset($byKind['planning']));
    $t->eq('F-news taak-id klopt', (int)($byKind['task']['id'] ?? 0), $newsTaskId);
    $t->eq('F-news taaktitel klopt', $byKind['task']['title'] ?? null, $newsTitle);
    $t->eq('F-news planning-id klopt', (int)($byKind['planning']['id'] ?? 0), $newsPlanningId);
    $t->eq('F-news planningtype klopt', $byKind['planning']['type'] ?? null, 'ib');

    // Tweede bezoek direct erna: leeg (gemarkeerd als gezien).
    $r = $newsWorker->request('GET', '/api/news.php');
    $t->status($r, 'F-news tweede bezoek lukt', 200);
    $t->eq('F-news tweede bezoek leeg', count($r['json']['data']['items'] ?? [-1]), 0);

    // Wijziging na het bezoek: het item is opnieuw zichtbaar. Seconde wachten:
    // updated_at heeft seconderesolutie en de vergelijking is strikt nieuwer.
    sleep(1);
    $r = $admin->request('PUT', '/api/tasks.php?id=' . $newsTaskId, ['notes' => 'Update na bezoek']);
    $t->ok('F-news taak wijzigen', ($r['json']['ok'] ?? null) === true);
    $r = $newsWorker->request('GET', '/api/news.php');
    $found = null;
    foreach (($r['json']['data']['items'] ?? []) as $item) {
        if (($item['kind'] ?? '') === 'task' && (int)($item['id'] ?? 0) === $newsTaskId) $found = $item;
    }
    $t->ok('F-news gewijzigde taak opnieuw zichtbaar', is_array($found));

    // Eigen items blijven privé: de beheerder ziet de medewerker-items niet.
    $r = $admin->request('GET', '/api/news.php');
    $adminIds = [];
    foreach (($r['json']['data']['items'] ?? []) as $item) {
        $adminIds[] = ($item['kind'] ?? '') . ':' . ($item['id'] ?? 0);
    }
    $t->ok('F-news beheerder ziet medewerkertaak niet', !in_array('task:' . $newsTaskId, $adminIds, true));
    $t->ok('F-news beheerder ziet medewerkersplanning niet', !in_array('planning:' . $newsPlanningId, $adminIds, true));

    $ctx->absorb(get_defined_vars());
}
