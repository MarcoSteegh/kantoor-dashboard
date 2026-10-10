<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-ops.php
 *
 * Beheer: healthcheck, alertmelding, usage-metrics en foutmarkeringslog.
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Status (healthcheck)
 */
function section_status_healthcheck(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Status (healthcheck) ----------
    $t->section('Status (healthcheck)');

    $r = $anon->request('GET', '/api/health.php');
    $t->status($r, 'health zonder sessie -> 401', 401);

    $healthWorkerName = 'healthworker' . $stamp;
    $r = $admin->request('POST', '/api/users.php', ['name' => $healthWorkerName, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('health-medewerker aanmaken', ($r['json']['ok'] ?? null) === true);

    $healthWorker = new ApiClient($baseUrl);
    $r = $healthWorker->login($healthWorkerName, 'Wachtwoord123!');
    $t->ok('health-medewerker kan inloggen', ($r['json']['ok'] ?? null) === true);

    $r = $healthWorker->request('GET', '/api/health.php');
    $t->status($r, 'health als medewerker -> 403', 403);

    $r = $admin->request('GET', '/api/health.php');
    $t->status($r, 'health als beheerder -> 200', 200);
    $t->ok('health ok:true', ($r['json']['ok'] ?? null) === true);
    $t->matches('health versie-formaat', (string)($r['json']['data']['version'] ?? ''), '/^\d+\.\d+\.\d+$/');
    $t->ok('health db.ok', ($r['json']['data']['db']['ok'] ?? null) === true);
    $t->ok('health db up-to-date', ($r['json']['data']['db']['up_to_date'] ?? null) === true);
    $t->ok('health db schema-version >= 24', ($r['json']['data']['db']['schema_version'] ?? 0) >= 24);
    $t->ok('health credentials-key ingesteld', ($r['json']['data']['credential_key_set'] ?? null) === true);
    $t->ok('health errors-telling is getal', is_int($r['json']['data']['errors']['last_24h'] ?? null));
    $t->ok('health recente fouten is array', is_array($r['json']['data']['errors']['recent'] ?? null));
    $t->ok('health actieve sessies >= 1', ($r['json']['data']['active_sessions'] ?? 0) >= 1);
    $t->ok('health laatste activiteit gevuld', ($r['json']['data']['last_activity'] ?? '') !== null && $r['json']['data']['last_activity'] !== null);
    $t->ok('health bevat usage-overzicht', is_array($r['json']['data']['usage'] ?? null));
    $t->ok('health request-totaal >= 1', ($r['json']['data']['requests']['total'] ?? 0) >= 1);
    $t->ok('health request-avg is getal', is_int($r['json']['data']['requests']['avg_duration_ms'] ?? null));
    $t->ok('health request-by_endpoint is array', is_array($r['json']['data']['requests']['by_endpoint'] ?? null));
    $t->ok('health request-slowest is array', is_array($r['json']['data']['requests']['slowest'] ?? null));
    $t->ok('health alerts is array', is_array($r['json']['data']['alerts'] ?? null));
    foreach ($r['json']['data']['alerts'] ?? [] as $alert) {
        $t->ok('health alert heeft severity', in_array($alert['severity'] ?? '', ['warning', 'critical'], true));
        $t->ok('health alert heeft code/title/detail',
            ($alert['code'] ?? '') !== '' && ($alert['title'] ?? '') !== '' && ($alert['detail'] ?? '') !== '');
    }

    $bk = $r['json']['data']['backup'] ?? null;
    $t->ok('health backup is array', is_array($bk));
    $t->ok('health backup.exists is bool', is_bool($bk['exists'] ?? null));
    $t->ok('health backup.latest is string|null', is_string($bk['latest'] ?? null) || ($bk['latest'] ?? null) === null);
    $t->ok('health backup.latest_age_hours is getal|null', is_int($bk['latest_age_hours'] ?? null) || is_float($bk['latest_age_hours'] ?? null) || ($bk['latest_age_hours'] ?? null) === null);
    $t->ok('health backup.restore is array', is_array($bk['restore'] ?? null));
    $t->ok('health backup.restore.ran is bool', is_bool($bk['restore']['ran'] ?? null));
    $t->ok('health backup.last_failed is bool', is_bool($bk['last_failed'] ?? null));
    // CI: de setup plaatst een dummy-back-up; de healthcheck moet die zien.
    $t->ok('health backup CI-dummy aanwezig', ($bk['exists'] ?? null) === true);
    $t->ok('health backup CI-bestand herkend', ($bk['latest'] ?? '') === 'kantoor_dashboard_2026-01-01_000000.sql.zip');
    $t->ok('health geen no_backup-alert in CI', !in_array('no_backup', array_column($r['json']['data']['alerts'] ?? [], 'code'), true));
    $t->ok('health https is bool', is_bool($r['json']['data']['https'] ?? null));
    $t->ok('health loopback is bool', is_bool($r['json']['data']['loopback'] ?? null));
    $t->ok('health proxy_headers is bool', is_bool($r['json']['data']['proxy_headers'] ?? null));
    $t->ok('health proxy_trusted is bool', is_bool($r['json']['data']['proxy_trusted'] ?? null));
    $t->ok('health geen https_disabled-alert op loopback-CI', !in_array('https_disabled', array_column($r['json']['data']['alerts'] ?? [], 'code'), true));
    $t->ok('health notify is array', is_array($r['json']['data']['notify'] ?? null));
    $t->ok('health notify.webhook is bool', is_bool($r['json']['data']['notify']['webhook'] ?? null));
    $t->ok('health notify.email is bool', is_bool($r['json']['data']['notify']['email'] ?? null));
    $t->ok('health notify.notify_recovery is bool', is_bool($r['json']['data']['notify']['notify_recovery'] ?? null));
    $t->ok('health notify.mail_delivery is mail|smtp', in_array($r['json']['data']['notify']['mail_delivery'] ?? null, ['mail', 'smtp'], true));


    $ctx->absorb(get_defined_vars());
}

/**
 * Alert-testmelding
 */
function section_alert_testmelding(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Alert-testmelding ----------
    $t->section('Alert-testmelding');
    $r = $anon->request('POST', '/api/health-alert-test.php');
    $t->status($r, 'alert-test anon -> 403 (CSRF eerst)', 403);
    $r = $healthWorker->request('POST', '/api/health-alert-test.php');
    $t->status($r, 'alert-test als medewerker -> 403', 403);
    $r = $admin->request('POST', '/api/health-alert-test.php');
    $t->ok('alert-test zonder kanalen -> nette fout', ($r['json']['ok'] ?? null) === false);
    $t->ok('alert-test noemt configuratie', str_contains((string)($r['json']['error'] ?? ''), 'ALERT_WEBHOOK_URL'));


    $ctx->absorb(get_defined_vars());
}

/**
 * Usage metrics
 */
function section_usage_metrics(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Usage metrics ----------
    $t->section('Usage metrics');

    $r = $anon->request('POST', '/api/usage.php', ['mode' => 'dashboard']);
    $t->status($r, 'usage anon -> 403 (CSRF eerst)', 403);

    $r = $healthWorker->request('POST', '/api/usage.php', ['mode' => 'dashboard']);
    $t->ok('usage als medewerker loggen', ($r['json']['ok'] ?? null) === true);

    $r = $healthWorker->request('POST', '/api/usage.php', ['mode' => 'dossiers', 'view_id' => 'calendar']);
    $t->ok('usage met view_id loggen', ($r['json']['ok'] ?? null) === true);

    $r = $healthWorker->request('POST', '/api/usage.php', ['mode' => 'onbekend']);
    $t->ok('usage ongeldige module afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $healthWorker->request('GET', '/api/usage.php?days=7');
    $t->status($r, 'usage-overzicht als medewerker -> 403', 403);

    $r = $admin->request('GET', '/api/usage.php?days=7');
    $t->status($r, 'usage-overzicht als beheerder -> 200', 200);
    $t->ok('usage ok:true', ($r['json']['ok'] ?? null) === true);
    $t->ok('usage totaal >= 2', ($r['json']['data']['total'] ?? 0) >= 2);
    $t->ok('usage by_mode is array', is_array($r['json']['data']['by_mode'] ?? null));
    $t->ok('usage by_user is array', is_array($r['json']['data']['by_user'] ?? null));

    $healthWorkerId = fetchUserIdByName($admin, $healthWorkerName);
    if ($healthWorkerId > 0) {
        $r = $admin->request('DELETE', '/api/users.php?id=' . $healthWorkerId);
        $t->ok('health-medewerker opruimen', ($r['json']['ok'] ?? null) === true);
    }


    $ctx->absorb(get_defined_vars());
}

/**
 * Fouten markeren (app_log)
 */
function section_fouten_markeren_app_log(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Fouten markeren (app_log) ----------
    $t->section('Fouten markeren');

    // Deterministic nieuwe app_log-regel maken: een ongeldige JSON-body wordt
    // door apiRequest.php afgewezen én vastgelegd via logAppError().
    $r = $admin->request('GET', '/api/health.php');
    $beforeIds = array_map(static fn(array $e): int => (int)($e['id'] ?? 0), $r['json']['data']['errors']['recent'] ?? []);

    $r = $anon->request('POST', '/api/health.php', null, false, 'ongeldige json');
    $t->status($r, 'ongeldige JSON -> 400', 400);
    $t->ok('ongeldige JSON gemeld', str_contains($r['raw'], 'ongeldige JSON'));

    $r = $admin->request('GET', '/api/health.php');
    $newOnes = array_values(array_filter($r['json']['data']['errors']['recent'] ?? [], static fn(array $e): bool => !in_array((int)($e['id'] ?? 0), $beforeIds, true)));
    $t->ok('ongeldige JSON als fout gelogd', count($newOnes) >= 1);
    $errId = (int)($newOnes[0]['id'] ?? 0);
    $t->ok('nieuwe fout begint als open', ($newOnes[0]['resolved_at'] ?? null) === null);

    $r = $healthWorker->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'resolve']);
    $t->status($r, 'resolve als medewerker -> 403', 403);

    $r = $anon->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'resolve'], false);
    $t->status($r, 'resolve zonder sessie -> 403 (CSRF eerst)', 403);

    $r = $admin->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'resolve']);
    $t->ok('resolve als beheerder -> ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('resolve geeft resolved:true', ($r['json']['data']['resolved'] ?? null) === true);
    $t->ok('resolve geeft resolved_at', is_string($r['json']['data']['resolved_at'] ?? null));

    $r = $admin->request('GET', '/api/health.php');
    $row = null;
    foreach ($r['json']['data']['errors']['recent'] ?? [] as $e) {
        if ((int)($e['id'] ?? 0) === $errId) $row = $e;
    }
    $t->ok('opgeloste fout nog zichtbaar in recent (met resolved_at)', is_array($row) && ($row['resolved_at'] ?? null) !== null);

    $r = $admin->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'reopen']);
    $t->ok('reopen als beheerder -> ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('reopen geeft resolved:false', ($r['json']['data']['resolved'] ?? null) === false);

    $r = $admin->request('POST', '/api/errors.php', ['id' => 999999999, 'action' => 'resolve']);
    $t->ok('resolve onbekend id afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('POST', '/api/errors.php', ['id' => $errId, 'action' => 'boom']);
    $t->ok('ongeldige actie afgewezen', ($r['json']['ok'] ?? null) === false);


    $ctx->absorb(get_defined_vars());
}
