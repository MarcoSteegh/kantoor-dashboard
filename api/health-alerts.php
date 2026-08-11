<?php
declare(strict_types=1);
// api/health-alerts.php — drempel-alerting voor het statusoverzicht.
// Berekent alerts op basis van verzamelde health-data (health.php) en
// drempelwaarden hieronder. Geen DB nodig, dus eenvoudig unit-testbaar.

const HEALTH_AVG_THRESHOLD_MS = 1000;   // gemiddelde response-tijd (per endpoint én totaal)
const HEALTH_MAX_THRESHOLD_MS = 5000;   // traagste enkel verzoek
const HEALTH_ERRORS_24H_THRESHOLD = 5;  // openstaande fouten in 24u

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

    return $alerts;
}
