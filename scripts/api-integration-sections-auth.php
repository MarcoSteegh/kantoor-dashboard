<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-auth.php
 *
 * Toegang: authenticatie, beveiliging, gebruikersbeheer, herkoppeling,
 * versleutelde credentials, MFA en de audittrail.
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

/**
 * Auth & beveiliging
 */
function section_auth_beveiliging(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Auth & beveiliging ----------
    $t->section('Auth & beveiliging');

    $r = $anon->request('GET', '/api/app-config.php');
    $t->status($r, 'app-config is publiek', 200);
    $t->ok('app-config ok:true', ($r['json']['ok'] ?? null) === true);
    $t->ok('app-config heeft statuses', in_array('In voorbereiding', $r['json']['data']['statuses'] ?? [], true));
    $t->ok('app-config heeft planningTypes', count($r['json']['data']['planningTypes'] ?? []) >= 1);
    $t->matches('app-config versie-formaat', (string)($r['json']['data']['version'] ?? ''), '/^\d+\.\d+\.\d+$/');

    $r = $anon->request('GET', '/api/me.php');
    $t->ok('me zonder sessie -> niet ingelogd', ($r['json']['ok'] ?? null) === false);

    $r = $anon->request('GET', '/api/users.php');
    $t->status($r, 'users zonder sessie -> 401', 401);

    $r = $anon->request('POST', '/api/login.php', ['name' => 'admin', 'password' => 'fout-wachtwoord'], false);
    $t->status($r, 'login met fout wachtwoord', 401);
    $t->ok('login fout -> ok:false', ($r['json']['ok'] ?? null) === false);
    $t->matches('login fout melding', (string)($r['json']['error'] ?? ''), '/Ongeldige combinatie/');

    $r = $admin->login('admin', 'AdminTest1234!');
    $t->status($r, 'login admin', 200);
    $t->ok('login admin ok', ($r['json']['ok'] ?? null) === true);
    $t->eq('login admin rol', $r['json']['user']['role'] ?? null, 'beheerder');
    $t->ok('login geeft csrf_token', ($r['json']['user']['csrf_token'] ?? '') !== '');

    $r = $admin->request('GET', '/api/me.php');
    $t->ok('me na login', ($r['json']['ok'] ?? null) === true && ($r['json']['user']['name'] ?? '') === 'admin');

    $r = $admin->request('POST', '/api/tasks.php', ['title' => 'x', 'status' => 'In voorbereiding', 'deadline' => '2030-01-01'], false);
    $t->status($r, 'muterend zonder CSRF -> 403', 403);
    $t->matches('CSRF-foutmelding', (string)($r['json']['error'] ?? ''), '/Ongeldig CSRF-token/');


    $ctx->absorb(get_defined_vars());
}

/**
 * Gebruikersbeheer
 */
function section_gebruikersbeheer(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Gebruikersbeheer ----------
    $t->section('Gebruikersbeheer');

    $workerName = 'testmedewerker' . $stamp;
    $workerPassword = 'Wachtwoord123!';

    $r = $admin->request('POST', '/api/users.php', [
        'name' => $workerName,
        'password' => $workerPassword,
        'role' => 'medewerker',
        'extension' => '1234',
    ]);
    $t->ok('medewerker aanmaken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('GET', '/api/users.php');
    $t->ok('users-lijst ok', ($r['json']['ok'] ?? null) === true);
    $foundUsers = array_filter($r['json']['data'] ?? [], static fn($u) => ($u['name'] ?? '') === $workerName);
    $t->ok('medewerker in lijst', count($foundUsers) >= 1);
    $workerUserId = (int)(current($foundUsers)['id'] ?? 0);
    $t->ok('medewerker id > 0', $workerUserId > 0);

    $r = $admin->request('POST', '/api/users.php', ['name' => 'te-kort', 'password' => 'kort1', 'role' => 'medewerker']);
    $t->ok('zwak wachtwoord -> error', ($r['json']['ok'] ?? null) === false);

    $r = $worker->login($workerName, $workerPassword);
    $t->ok('medewerker kan inloggen', ($r['json']['ok'] ?? null) === true);

    $r = $worker->request('POST', '/api/users.php', ['name' => 'mag-niet', 'password' => 'Wachtwoord456!', 'role' => 'medewerker']);
    $t->status($r, 'medewerker mag geen gebruiker aanmaken -> 403', 403);

    $r = $admin->request('PUT', '/api/users.php?id=' . $workerUserId, ['name' => $workerName, 'role' => 'beheerder']);
    $t->ok('rol bijwerken', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('DELETE', '/api/users.php?id=' . $workerUserId);
    $t->ok('medewerker verwijderen', ($r['json']['ok'] ?? null) === true);


    $ctx->absorb(get_defined_vars());
}

/**
 * Herkoppeling (reassign)
 */
function section_herkoppeling_reassign(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Herkoppeling (reassign) ----------
    $t->section('Herkoppeling');

    $userA = 'reassignA' . $stamp;
    $userB = 'reassignB' . $stamp;
    $r = $admin->request('POST', '/api/users.php', ['name' => $userA, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('gebruiker A aanmaken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('POST', '/api/users.php', ['name' => $userB, 'password' => 'Wachtwoord123!', 'role' => 'medewerker']);
    $t->ok('gebruiker B aanmaken', ($r['json']['ok'] ?? null) === true);

    $idA = fetchUserIdByName($admin, $userA);
    $idB = fetchUserIdByName($admin, $userB);
    $t->ok('twee testgebruikers aangemaakt', $idA > 0 && $idB > 0);

    if ($idA > 0 && $idB > 0) {
        $r = $admin->request('POST', '/api/tasks.php', ['title' => "Reassigntaak $stamp", 'status' => 'Uitvoeren', 'deadline' => $deadline, 'user_id' => $idA]);
        $t->ok('taak met toewijzing aanmaken', ($r['json']['ok'] ?? null) === true);
        $reassignTaskId = (int)($r['json']['data']['id'] ?? 0);

        $r = $admin->request('POST', '/api/reassign.php', ['from_user_id' => $idA, 'to_user_id' => $idB]);
        $t->ok('herkoppeling ok', ($r['json']['ok'] ?? null) === true);
        $t->ok('herkoppeling heeft minstens 1 item verplaatst', ($r['json']['data']['bijgewerkt'] ?? 0) >= 1);

        $r = $admin->request('DELETE', '/api/tasks.php?id=' . $reassignTaskId);
        $t->ok('reassigntaak opruimen', ($r['json']['ok'] ?? null) === true);
        $r = $admin->request('DELETE', '/api/users.php?id=' . $idA);
        $r = $admin->request('DELETE', '/api/users.php?id=' . $idB);
    }


    $ctx->absorb(get_defined_vars());
}

/**
 * Credentials (versleuteld)
 */
function section_credentials_versleuteld(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Credentials (versleuteld) ----------
    $t->section('Credentials');

    $credentialName = 'Integratietest Site ' . $stamp;
    $r = $admin->request('POST', '/api/credentials.php', [
        'site_name' => $credentialName,
        'username' => 'gebruiker1',
        'password' => 'Geheim123!',
        'category' => 'overig',
        'url' => 'https://example.com',
        'notes' => 'test',
    ]);
    $t->ok('credential aanmaken', ($r['json']['ok'] ?? null) === true);
    $credentialId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('credential id > 0', $credentialId > 0);

    $r = $admin->request('GET', '/api/credentials.php?action=password&id=' . $credentialId);
    $t->eq('credential wachtwoord round-trip', $r['json']['data']['password'] ?? null, 'Geheim123!');

    $r = $admin->request('GET', '/api/credentials.php?search=' . urlencode('Integratietest Site'));
    $t->ok('credentials zoeken', ($r['json']['data']['total'] ?? 0) >= 1);
    $created = null;
    foreach (($r['json']['data']['data'] ?? []) as $c) {
        if (($c['id'] ?? 0) === $credentialId) { $created = $c; break; }
    }
    $t->ok('credential heeft rotatieveld', is_array($created['rotation'] ?? null));
    $t->ok('verse credential heeft password_changed_at', is_string($created['password_changed_at'] ?? null) && $created['password_changed_at'] !== '');
    $t->ok('verse credential is niet vervallen', ($created['rotation']['rotation_due'] ?? true) === false);
    $t->ok('wachtwoordleeftijd is een getal', is_numeric($created['rotation']['password_age_days'] ?? null));

    $r = $admin->request('PUT', '/api/credentials.php?id=' . $credentialId, [
        'site_name' => $credentialName,
        'username' => 'gebruiker2',
        'password' => 'NieuwGeheim456!',
    ]);
    $t->ok('credential bijwerken', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('GET', '/api/credentials.php?action=password&id=' . $credentialId);
    $t->eq('credential nieuw wachtwoord', $r['json']['data']['password'] ?? null, 'NieuwGeheim456!');

    $r = $admin->request('GET', '/api/credentials.php?search=' . urlencode('Integratietest Site'));
    $updated = null;
    foreach (($r['json']['data']['data'] ?? []) as $c) {
        if (($c['id'] ?? 0) === $credentialId) { $updated = $c; break; }
    }
    $t->ok('na wachtwoordwijziging nog niet vervallen', ($updated['rotation']['rotation_due'] ?? true) === false);

    $r = $admin->request('DELETE', '/api/credentials.php?id=' . $credentialId);
    $t->ok('credential verwijderen', ($r['json']['ok'] ?? null) === true);


    $ctx->absorb(get_defined_vars());
}

/**
 * MFA (2FA/TOTP)
 */
function section_mfa_2fa_totp(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- MFA (2FA/TOTP) ----------
    $t->section('MFA (2FA/TOTP)');

    $r = $anon->request('GET', '/api/mfa.php');
    $t->status($r, 'mfa zonder sessie -> 401', 401);
    $r = $worker->request('GET', '/api/mfa.php');
    $t->status($r, 'mfa als medewerker beschikbaar', 200);

    $r = $admin->request('GET', '/api/mfa.php');
    $t->ok('mfa-status beheerder ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('testbeheerder heeft 2FA aan', ($r['json']['data']['enabled'] ?? null) === true);

    // Nieuwe medewerker: eerste login toont de verplichte enroll-stap.
    $mfaWorkerName = 'mfaworker' . $stamp;
    $mfaWorkerPass = 'SI_SECRET_PASSWORD_X6T82GQW';
    $r = $admin->request('POST', '/api/users.php', ['name' => $mfaWorkerName, 'password' => $mfaWorkerPass, 'role' => 'medewerker']);
    $t->ok('mfa-medewerker aanmaken', ($r['json']['ok'] ?? null) === true);
    $mfaWorkerId = fetchUserIdByName($admin, $mfaWorkerName);
    $mfaWorker = new ApiClient($baseUrl);
    $r = $mfaWorker->request('POST', '/api/login.php', ['name' => $mfaWorkerName, 'password' => $mfaWorkerPass], false);
    $t->ok('medewerker-login vereist MFA', ($r['json']['mfaRequired'] ?? null) === true);
    $t->ok('medewerker moet eerst enrollen', ($r['json']['enrollRequired'] ?? null) === true);
    $workerEnrollSecret = (string)($r['json']['secret'] ?? '');
    $t->ok('medewerker-enroll geeft geheim', $workerEnrollSecret !== '');
    $workerMfaToken = (string)($r['json']['mfaToken'] ?? '');
    $r = $mfaWorker->request('POST', '/api/login.php', ['action' => 'mfa', 'mfaToken' => $workerMfaToken, 'code' => totpCurrentCode($workerEnrollSecret)], false);
    $t->ok('medewerker logt in met geldige 2FA-code', ($r['json']['ok'] ?? null) === true);
    $mfaWorker->setCsrfToken((string)($r['json']['user']['csrf_token'] ?? ''));
    $r = $mfaWorker->request('GET', '/api/mfa.php');
    $t->ok('medewerker heeft 2FA na enroll aan', ($r['json']['data']['enabled'] ?? null) === true);
    $r = $mfaWorker->login($mfaWorkerName, $mfaWorkerPass, $workerEnrollSecret);
    $t->ok('tweede medewerker-login vereist en accepteert MFA', ($r['json']['ok'] ?? null) === true);
    if ($mfaWorkerId > 0) $admin->request('DELETE', '/api/users.php?id=' . $mfaWorkerId);

    // Nieuwe beheerder: eerste login toont de enroll-stap (server genereert geheim).
    $mfaAdminName = 'mfaadmin' . $stamp;
    $mfaAdminPass = 'MfaAdmin123!';
    $r = $admin->request('POST', '/api/users.php', ['name' => $mfaAdminName, 'password' => $mfaAdminPass, 'role' => 'beheerder']);
    $t->ok('mfa-beheerder aanmaken', ($r['json']['ok'] ?? null) === true);
    $mfaAdminId = fetchUserIdByName($admin, $mfaAdminName);

    $mfaAdmin = new ApiClient($baseUrl);
    $r = $mfaAdmin->request('POST', '/api/login.php', ['name' => $mfaAdminName, 'password' => $mfaAdminPass], false);
    $t->ok('login zonder 2FA -> mfaRequired', ($r['json']['mfaRequired'] ?? null) === true);
    $t->ok('enroll verplicht', ($r['json']['enrollRequired'] ?? null) === true);
    $enrollSecret = (string)($r['json']['secret'] ?? '');
    $t->ok('enroll geeft geheim', $enrollSecret !== '');
    $t->matches('enroll geeft otpauthUri', (string)($r['json']['otpauthUri'] ?? ''), '/^otpauth:\/\/totp\//');

    $mfaToken = (string)$r['json']['mfaToken'];
    $r = $mfaAdmin->request('POST', '/api/login.php', ['action' => 'mfa', 'mfaToken' => $mfaToken, 'code' => '000000'], false);
    $t->ok('verkeerde 2FA-code -> fout', ($r['json']['ok'] ?? null) === false);

    $r = $mfaAdmin->request('POST', '/api/login.php', ['action' => 'mfa', 'mfaToken' => $mfaToken, 'code' => totpCurrentCode($enrollSecret)], false);
    $t->ok('geldige 2FA-code -> ingelogd', ($r['json']['ok'] ?? null) === true);
    $t->ok('mfa-login geeft csrf_token', ($r['json']['user']['csrf_token'] ?? '') !== '');
    $mfaAdmin->setCsrfToken((string)($r['json']['user']['csrf_token'] ?? ''));

    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('mfa-status na enroll aan', ($r['json']['data']['enabled'] ?? null) === true);

    // Tweede login: nu ingeschreven, geen geheim meer in de response.
    $r = $mfaAdmin->login($mfaAdminName, $mfaAdminPass, $enrollSecret);
    $t->ok('tweede login met MFA -> ingelogd', ($r['json']['ok'] ?? null) === true);

    // Uitschakelen via Instellingen: verkeerde code faalt, goede code slaagt.
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'disable', 'code' => '000000']);
    $t->ok('disable met verkeerde code -> fout', ($r['json']['ok'] ?? null) === false);
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'disable', 'code' => totpCurrentCode($enrollSecret)]);
    $t->ok('disable met geldige code', ($r['json']['ok'] ?? null) === true);
    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('mfa na disable uit', ($r['json']['data']['enabled'] ?? null) === false);

    // Inschakelen vereist eerst een nieuw geheim.
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'enable', 'code' => totpCurrentCode($enrollSecret)]);
    $t->ok('enable zonder generate -> fout', ($r['json']['ok'] ?? null) === false);

    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'generate']);
    $genSecret = (string)($r['json']['data']['secret'] ?? '');
    $t->ok('generate geeft geheim', $genSecret !== '');
    $t->matches('generate geeft otpauthUri', (string)($r['json']['data']['otpauthUri'] ?? ''), '/^otpauth:\/\/totp\//');
    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('na generate nog niet actief', ($r['json']['data']['enabled'] ?? null) === false);

    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'enable', 'code' => '000000']);
    $t->ok('enable met verkeerde code -> fout', ($r['json']['ok'] ?? null) === false);
    $r = $mfaAdmin->request('POST', '/api/mfa.php', ['action' => 'enable', 'code' => totpCurrentCode($genSecret)]);
    $t->ok('enable met geldige code', ($r['json']['ok'] ?? null) === true);
    $r = $mfaAdmin->request('GET', '/api/mfa.php');
    $t->ok('mfa na enable weer aan', ($r['json']['data']['enabled'] ?? null) === true);

    if ($mfaAdminId > 0) {
        $r = $admin->request('DELETE', '/api/users.php?id=' . $mfaAdminId);
        $t->ok('mfa-beheerder opruimen', ($r['json']['ok'] ?? null) === true);
    }

    // Beheerder-reset (nieuwe telefoon): oude sessie en tokens intrekken,
    // waarna de gebruiker zelf opnieuw enrolt via de gewone login-flow.
    $resetName = 'mfareset' . $stamp;
    $resetPass = 'MfaReset123!';
    $r = $admin->request('POST', '/api/users.php', ['name' => $resetName, 'password' => $resetPass, 'role' => 'medewerker']);
    $t->ok('mfa-reset testgebruiker aanmaken', ($r['json']['ok'] ?? null) === true);
    $resetId = fetchUserIdByName($admin, $resetName);
    $t->ok('mfa-reset id > 0', $resetId > 0);

    $mfaResetClient = new ApiClient($baseUrl);
    $r = $mfaResetClient->request('POST', '/api/login.php', ['name' => $resetName, 'password' => $resetPass], false);
    $oldSecret = (string)($r['json']['secret'] ?? '');
    $oldToken = (string)($r['json']['mfaToken'] ?? '');
    $t->ok('reset-gebruiker enroll geeft geheim', $oldSecret !== '');
    $r = $mfaResetClient->request('POST', '/api/login.php', ['action' => 'mfa', 'mfaToken' => $oldToken, 'code' => totpCurrentCode($oldSecret)], false);
    $t->ok('reset-gebruiker logt in met oud geheim', ($r['json']['ok'] ?? null) === true);
    $mfaResetClient->setCsrfToken((string)($r['json']['user']['csrf_token'] ?? ''));
    $r = $mfaResetClient->request('GET', '/api/mfa.php');
    $t->ok('reset-gebruiker heeft 2FA aan', ($r['json']['data']['enabled'] ?? null) === true);

    // Openstaande 2FA-login-token vóór de reset: moet daarna onbruikbaar zijn.
    $pendingClient = new ApiClient($baseUrl);
    $r = $pendingClient->request('POST', '/api/login.php', ['name' => $resetName, 'password' => $resetPass], false);
    $pendingToken = (string)($r['json']['mfaToken'] ?? '');
    $t->ok('pending mfaToken voor reset', $pendingToken !== '' && empty($r['json']['secret']));

    $r = $worker->request('POST', '/api/mfa.php', ['action' => 'reset', 'user_id' => $resetId]);
    $t->status($r, 'mfa-reset door medewerker -> 403', 403);
    $r = $admin->request('POST', '/api/mfa.php', ['action' => 'reset']);
    $t->status($r, 'mfa-reset zonder user_id -> 400', 400);
    $r = $admin->request('POST', '/api/mfa.php', ['action' => 'reset', 'user_id' => 99999999]);
    $t->status($r, 'mfa-reset onbekende gebruiker -> 404', 404);

    $r = $admin->request('POST', '/api/mfa.php', ['action' => 'reset', 'user_id' => $resetId]);
    $t->ok('beheerder reset 2FA', ($r['json']['ok'] ?? null) === true);
    $t->eq('reset antwoord enabled', $r['json']['data']['enabled'] ?? null, false);
    $t->eq('reset antwoord user_id', $r['json']['data']['user_id'] ?? null, $resetId);
    $t->ok('reset antwoord bevat geen secret', !array_key_exists('secret', $r['json']['data'] ?? []));

    $r = $mfaResetClient->request('GET', '/api/mfa.php');
    $t->status($r, 'oude sessie na reset -> 401', 401);

    $r = $pendingClient->request('POST', '/api/login.php', ['action' => 'mfa', 'mfaToken' => $pendingToken, 'code' => totpCurrentCode($oldSecret)], false);
    $t->ok('oud mfaToken na reset onbruikbaar', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('GET', '/api/audit.php?limit=100');
    $resetLogs = array_values(array_filter(
        $r['json']['data'] ?? [],
        static fn($row) => ($row['action'] ?? '') === 'mfa_reset' && (int)($row['entity_id'] ?? 0) === $resetId,
    ));
    $t->ok('mfa_reset in auditlog', count($resetLogs) >= 1);
    $t->ok('auditlog bevat geen TOTP-geheim', $resetLogs !== [] && !str_contains((string)($resetLogs[0]['summary'] ?? ''), $oldSecret));

    $r = $pendingClient->request('POST', '/api/login.php', ['name' => $resetName, 'password' => $resetPass], false);
    $t->ok('na reset opnieuw enroll verplicht', ($r['json']['enrollRequired'] ?? null) === true);
    $newSecret = (string)($r['json']['secret'] ?? '');
    $t->ok('na reset nieuw geheim', $newSecret !== '' && $newSecret !== $oldSecret);
    $r = $pendingClient->request('POST', '/api/login.php', [
        'action' => 'mfa',
        'mfaToken' => (string)($r['json']['mfaToken'] ?? ''),
        'code' => totpCurrentCode($newSecret),
    ], false);
    $t->ok('na reset login met nieuw geheim', ($r['json']['ok'] ?? null) === true);
    $pendingClient->setCsrfToken((string)($r['json']['user']['csrf_token'] ?? ''));
    $r = $pendingClient->request('GET', '/api/mfa.php');
    $t->ok('na reset 2FA met nieuwe telefoon aan', ($r['json']['data']['enabled'] ?? null) === true);

    if ($resetId > 0) $admin->request('DELETE', '/api/users.php?id=' . $resetId);


    $ctx->absorb(get_defined_vars());
}

/**
 * Audit & overig
 */
function section_audit_overig(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Audit & overig ----------
    $t->section('Audit & overig');

    $r = $admin->request('GET', '/api/audit.php?limit=20');
    $t->ok('audit-lijst ok', ($r['json']['ok'] ?? null) === true);
    $t->ok('audit heeft entries', ($r['json']['total'] ?? 0) >= 1);

    $r = $admin->request('GET', '/api/folder-templates.php');
    $t->ok('folder-templates ophalen', ($r['json']['ok'] ?? null) === true);


    $ctx->absorb(get_defined_vars());
}
