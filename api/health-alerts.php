<?php
declare(strict_types=1);
// api/health-alerts.php — drempel-alerting voor het statusoverzicht.
// Berekent alerts op basis van verzamelde health-data (health.php) en
// drempelwaarden hieronder. Geen DB nodig, dus eenvoudig unit-testbaar.

const HEALTH_AVG_THRESHOLD_MS = 1000;   // gemiddelde response-tijd (per endpoint én totaal)
const HEALTH_MAX_THRESHOLD_MS = 5000;   // traagste enkel verzoek
const HEALTH_ERRORS_24H_THRESHOLD = 5;  // openstaande fouten in 24u
const BACKUP_STALE_HOURS = 48;          // nieuwste back-up mag niet ouder zijn
const RESTORE_TEST_STALE_HOURS = 192;   // restore-test mag niet ouder zijn (wekelijks gepland = 168u + marge)
// Bewust langlopende job-endpoints (externe API-pull, DB-back-up): daar is
// een response-tijd >1000 ms normaal. Path-suffix zodat het deploy-pad
// (bijv. /kantoor-dashboard/) er niet toe doet.
const HEALTH_SLOW_ENDPOINT_SKIP_PATHS = ['/api/sync.php', '/api/backup.php'];

/**
 * Bepaalt alerts op basis van de verzamelde health-data.
 *
 * @param array $h  Health-data zoals opgebouwd in api/health.php
 * @return array<int, array{severity:string, code:string, title:string, detail:string}>
 */
function healthAlerts(array $h): array {
    $alerts = [];

    // --- Kritiek: werking is direct in het geding ---------------------------
    if (empty($h['db']['ok'])) {
        $alerts[] = [
            'severity' => 'critical',
            'code' => 'db_down',
            'title' => 'Database niet bereikbaar',
            'detail' => 'De healthcheck kon geen verbinding maken met de database.',
        ];
    }
    if (empty($h['credential_key_set'])) {
        $alerts[] = [
            'severity' => 'critical',
            'code' => 'credentials_key_missing',
            'title' => 'CREDENTIALS_KEY ontbreekt',
            'detail' => 'Versleutelde inloggegevens (Toegang-tab) zijn niet bruikbaar; stel CREDENTIALS_KEY in.',
        ];
    }

    // --- Waarschuwing: transportbeveiliging ----------------------------------
    if (empty($h['https']) && empty($h['loopback'])) {
        $alerts[] = [
            'severity' => 'warning',
            'code' => 'https_disabled',
            'title' => 'Geen HTTPS',
            'detail' => 'Deze request kwam over onversleuteld HTTP binnen. Schakel TLS in (de .htaccess/web.config-redirect of een reverse proxy) zodat inloggegevens en sessies versleuteld worden.',
        ];
    }
    if (!empty($h['proxy_headers']) && empty($h['proxy_trusted'])) {
        $alerts[] = [
            'severity' => 'warning',
            'code' => 'proxy_untrusted',
            'title' => 'Reverse proxy niet vertrouwd',
            'detail' => 'De request bevat X-Forwarded-For/X-Real-IP, maar het bron-IP staat niet in TRUSTED_PROXY_IPS. Client-IPs worden dan als proxy-IP gelogd en de headers genegeerd. Voeg het proxy-IP toe aan TRUSTED_PROXY_IPS in .env.',
        ];
    }

    // --- Waarschuwing: omgeving ---------------------------------------------
    if (!empty($h['debug'])) {
        $alerts[] = [
            'severity' => 'warning',
            'code' => 'debug_enabled',
            'title' => 'Debug-modus staat aan',
            'detail' => 'Schakel APP_DEBUG uit in productie; nu lekken foutdetails naar de client.',
        ];
    }
    if (!empty($h['db']['pending'])) {
        $names = [];
        foreach ((array)$h['db']['pending'] as $m) {
            $names[] = 'v' . (int)($m['version'] ?? 0) . ' ' . (string)($m['name'] ?? '');
        }
        $alerts[] = [
            'severity' => 'warning',
            'code' => 'pending_migrations',
            'title' => 'Openstaande migraties',
            'detail' => 'Nog niet uitgevoerd: ' . implode(', ', $names) . '. Voer ze uit via update.php of de deploy-pipeline.',
        ];
    }

    // --- Waarschuwing: response-tijden --------------------------------------
    $requests = (array)($h['requests'] ?? []);
    $avg = (int)($requests['avg_duration_ms'] ?? 0);
    $max = (int)($requests['max_duration_ms'] ?? 0);
    $total = (int)($requests['total'] ?? 0);
    if ($total > 0 && $avg >= HEALTH_AVG_THRESHOLD_MS) {
        $alerts[] = [
            'severity' => 'warning',
            'code' => 'slow_avg_response',
            'title' => 'Gemiddelde response-tijd hoog',
            'detail' => 'Gemiddeld ' . $avg . ' ms over ' . $total . ' verzoeken (drempel ' . HEALTH_AVG_THRESHOLD_MS . ' ms).',
        ];
    }
    if ($max >= HEALTH_MAX_THRESHOLD_MS) {
        $alerts[] = [
            'severity' => 'warning',
            'code' => 'slow_max_response',
            'title' => 'Zeer traag verzoek gedetecteerd',
            'detail' => 'Het traagste verzoek duurde ' . $max . ' ms (drempel ' . HEALTH_MAX_THRESHOLD_MS . ' ms).',
        ];
    }
    foreach ((array)($requests['by_endpoint'] ?? []) as $e) {
        $endpoint = (string)($e['endpoint'] ?? '');
        $isLongJob = false;
        foreach (HEALTH_SLOW_ENDPOINT_SKIP_PATHS as $skipPath) {
            if (str_ends_with($endpoint, $skipPath)) {
                $isLongJob = true;
                break;
            }
        }
        if ($isLongJob) continue;
        $eAvg = (int)($e['avg_duration_ms'] ?? 0);
        if ($eAvg >= HEALTH_AVG_THRESHOLD_MS) {
            $alerts[] = [
                'severity' => 'warning',
                'code' => 'slow_endpoint',
                'title' => 'Trage endpoint',
                'detail' => (string)($e['endpoint'] ?? '') . ' gemiddeld ' . $eAvg . ' ms over ' . (int)($e['count'] ?? 0) . ' verzoeken (drempel ' . HEALTH_AVG_THRESHOLD_MS . ' ms).',
            ];
        }
    }

    // --- Waarschuwing: foutentelling ----------------------------------------
    $errors24 = (int)($h['errors']['last_24h'] ?? 0);
    if ($errors24 >= HEALTH_ERRORS_24H_THRESHOLD) {
        $alerts[] = [
            'severity' => 'warning',
            'code' => 'many_errors',
            'title' => 'Veel openstaande fouten (24u)',
            'detail' => $errors24 . ' openstaande fouten in de afgelopen 24 uur (drempel ' . HEALTH_ERRORS_24H_THRESHOLD . ').',
        ];
    }

    // --- Kritiek/waarschuwing: database-back-ups -----------------------------
    $backup = (array)($h['backup'] ?? []);
    if (empty($backup['exists'])) {
        $alerts[] = [
            'severity' => 'critical',
            'code' => 'no_backup',
            'title' => 'Geen database-back-up gevonden',
            'detail' => 'Er is geen back-upbestand in ' . (string)($backup['dir'] ?? '') . '. Maak een back-up (backup.ps1 of api/backup.php) of controleer BACKUP_DIR.',
        ];
    } else {
        $age = (float)($backup['latest_age_hours'] ?? 0.0);
        if ($age >= BACKUP_STALE_HOURS) {
            $alerts[] = [
                'severity' => 'warning',
                'code' => 'stale_backup',
                'title' => 'Database-back-up verouderd',
                'detail' => 'De nieuwste back-up (' . (string)($backup['latest'] ?? '?') . ') is ' . (string)(int)$age . ' uur oud (drempel ' . BACKUP_STALE_HOURS . ' uur).',
            ];
        }
        if (!empty($backup['last_failed'])) {
            $alerts[] = [
                'severity' => 'warning',
                'code' => 'backup_failed',
                'title' => 'Laatste back-up mislukt',
                'detail' => 'De laatste back-uppoging (op ' . (string)($backup['last_failed_at'] ?? '?') . ') is mislukt. Controleer de server-log.',
            ];
        }
        $restore = (array)($backup['restore'] ?? []);
        if (!empty($restore['ran'])) {
            if (empty($restore['ok'])) {
                $alerts[] = [
                    'severity' => 'warning',
                    'code' => 'restore_test_failed',
                    'title' => 'Restore-test mislukt',
                    'detail' => (string)($restore['detail'] ?? 'De laatste restore-test is mislukt. Controleer of de back-up herstelbaar is.'),
                ];
            } else {
                $lastRun = isset($restore['last_run']) ? strtotime((string)$restore['last_run']) : false;
                if ($lastRun !== false && (time() - $lastRun) >= RESTORE_TEST_STALE_HOURS * 3600) {
                    $alerts[] = [
                        'severity' => 'warning',
                        'code' => 'restore_test_stale',
                        'title' => 'Restore-test verouderd',
                        'detail' => 'De laatste geslaagde restore-test (op ' . (string)$restore['last_run'] . ') is ouder dan ' . RESTORE_TEST_STALE_HOURS . ' uur.',
                    ];
                }
            }
        } else {
            $alerts[] = [
                'severity' => 'warning',
                'code' => 'restore_test_missing',
                'title' => 'Restore-test nog niet uitgevoerd',
                'detail' => 'Plan de restore-test wekelijks in, bijv. via Task Scheduler: pwsh scripts\test_restore.ps1 -Schedule. Zo wordt herstel van de back-up regelmatig gecontroleerd.',
            ];
        }
    }

    return $alerts;
}
