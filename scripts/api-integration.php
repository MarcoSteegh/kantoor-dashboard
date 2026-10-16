<?php
declare(strict_types=1);

/**
 * scripts/api-integration.php
 *
 * HTTP-integratietests voor de API tegen een echte MySQL-database.
 * Vereist een draaiende PHP-server (php -S 127.0.0.1:8080) met KANTOOR_ENV_FILE
 * die naar een (test-)omgeving wijst.
 *
 * BELANGRIJK: zonder KANTOOR_ENV_FILE leest api/config.php de project-.env en
 * koppelt de server aan de LIVE database — login met testwachtwoord faalt dan.
 * Een preflight-check vangt dit af vóór de tests beginnen.
 *
 * Dit bestand is de ingang: het zet de context op en roept de testsecties in
 * een vaste volgorde aan. De secties zelf staan in de
 * api-integration-sections-*.php, de infrastructuur in api-integration-lib.php.
 *
 * Gebruik:
 *   php scripts/api-integration.php [base-url]
 *   (base-url default: http://127.0.0.1:8080)
 *
 * Exit-code 0 = alle tests geslaagd, 1 = minimaal één test gefaald.
 */

require_once __DIR__ . '/api-integration-lib.php';
require_once __DIR__ . '/api-integration-sections-auth.php';
require_once __DIR__ . '/api-integration-sections-crm.php';
require_once __DIR__ . '/api-integration-sections-news.php';
require_once __DIR__ . '/api-integration-sections-ops.php';
require_once __DIR__ . '/api-integration-sections-documents.php';
require_once __DIR__ . '/api-integration-sections-wwft.php';
require_once __DIR__ . '/api-integration-sections-wwft-guards.php';
require_once __DIR__ . '/api-integration-sections-wwft-invariants.php';
require_once __DIR__ . '/api-integration-sections-wwft-identity.php';
require_once __DIR__ . '/api-integration-sections-wwft-osr.php';require_once __DIR__ . '/api-integration-sections-wwft-retention.php';
require_once __DIR__ . '/api-integration-sections-wwft-prefill.php';
function runTests(string $baseUrl): int {
        $t = new TestRunner();
        $stamp = date('YmdHis') . random_int(100, 999);
    
        $preflight = preflightTestEnv($baseUrl);
        if ($preflight !== null) {
            echo $preflight . "\n";
            return 1;
        }
    
        $admin = new ApiClient($baseUrl);
        $worker = new ApiClient($baseUrl);
        $anon = new ApiClient($baseUrl);
    

    $ctx = new TestContext();
    $ctx->t = $t;
    $ctx->baseUrl = $baseUrl;
    $ctx->stamp = $stamp;
    $ctx->admin = $admin;
    $ctx->worker = $worker;
    $ctx->anon = $anon;

    section_auth_beveiliging($ctx);
    section_clienten($ctx);
    section_taken_opmerkingen($ctx);
    section_planning($ctx);
    section_gebruikersbeheer($ctx);
    section_herkoppeling_reassign($ctx);
    section_credentials_versleuteld($ctx);
    section_mfa_2fa_totp($ctx);
    section_audit_overig($ctx);
    section_status_healthcheck($ctx);
    section_alert_testmelding($ctx);
    section_usage_metrics($ctx);
    section_fouten_markeren_app_log($ctx);
    section_modellenbank($ctx);
    section_wwft_amlr($ctx);
    section_negatieve_api_tests($ctx);
    section_f4_actorvelden_server_side($ctx);
    section_snapshot_vs_save_invariant_test($ctx);
    section_reviewtermuijn_afgeleid_uit_risicoklasse($ctx);
    section_dossierteam_handler_id_reviewer_id_team_($ctx);
    section_risicofactoren_canonical_tabel_i_p_v_all($ctx);
    section_inhouds_gate_een_dossier_mag_niet_leeg_g($ctx);
    section_identificatie_en_verificatie_p1_02($ctx);
    section_wwft_osr($ctx);
    section_toepasselijke_onderzoeksstappen_per_cli_($ctx);
    section_bewaartermijn_f7($ctx);
    section_wwft_prefill_simplicate($ctx);
    section_dashboard_nieuws($ctx);

        // ---------- Uitloggen ----------
    
        $r = $admin->request('POST', '/api/logout.php', null, false);
        $t->ok('logout ok', ($r['json']['ok'] ?? null) === true);
    
        $r = $admin->request('GET', '/api/me.php');
        $t->ok('na logout niet meer ingelogd', ($r['json']['ok'] ?? null) === false);
    
        return $t->summary();

    return $t->summary();
}

// ---------------------------------------------------------------- main

$baseUrl = $argv[1] ?? getenv('API_BASE_URL') ?: DEFAULT_BASE_URL;
exit(runTests(rtrim($baseUrl, '/')));
