<?php
declare(strict_types=1);
// api/health-collect.php — verzamelt health-data voor het statusoverzicht.
// Gedeeld door api/health.php (webrequest) en api/alert-cron.php (CLI) zodat
// de geplande alert-controle exact dezelfde gegevens ziet als het Status-scherm.

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/migrate.php';
require_once __DIR__ . '/crypto.php';
require_once __DIR__ . '/version.php';
require_once __DIR__ . '/usage-summary.php';
require_once __DIR__ . '/request-summary.php';
require_once __DIR__ . '/backup-status.php';
require_once __DIR__ . '/log.php';

/**
 * @param bool $isWebRequest  true = webrequest-context (https/proxy-velden),
 *                            false = CLI-context (die velden bestaan dan niet).
 */
function collectHealthData(PDO $pdo, bool $isWebRequest): array {
    $dbOk = false;
    $dbVersion = 0;
    try {
        $pdo->query('SELECT 1');
        $dbOk = true;
        $dbVersion = getDbVersion($pdo);
    } catch (\Throwable $e) {
        logAppError('Healthcheck: DB-controle mislukt: ' . $e->getMessage(), 'health');
    }

    $expected = 0;
    $pending = [];
    if ($dbOk) {
        $allMigrations = getPendingMigrations(0);
        $versions = array_map(static fn(array $m): int => $m['version'], $allMigrations);
        $expected = $versions !== [] ? max($versions) : 0;
        $pending = array_map(
            static fn(array $m): array => ['version' => $m['version'], 'name' => $m['name']],
            getPendingMigrations($dbVersion)
        );
    }

    $errors24 = 0;
    $errors7d = 0;
    $recentErrors = [];
    try {
        // Tellers tellen alleen openstaande (niet-opgeloste) fouten.
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM app_log WHERE created_at >= ? AND resolved_at IS NULL');
        $stmt->execute([date('Y-m-d H:i:s', time() - 86400)]);
        $errors24 = (int)$stmt->fetchColumn();
        $stmt->execute([date('Y-m-d H:i:s', time() - 7 * 86400)]);
        $errors7d = (int)$stmt->fetchColumn();
        $recentErrors = $pdo->query('SELECT id, level, message, context, user_id, ip_address, created_at, resolved_at, resolved_by FROM app_log ORDER BY id DESC LIMIT 10')->fetchAll();
    } catch (\Throwable $e) {
        // app_log ontbreekt nog (vóór migratie 024)
    }

    $credentialKeySet = false;
    try {
        getCredentialKey();
        $credentialKeySet = true;
    } catch (\Throwable $e) {
        // CREDENTIALS_KEY niet ingesteld
    }

    $activeSessions = 0;
    try {
        // Alleen sessies die binnen SESSION_LIFETIME (8 uur) zijn gezien tellen als actief.
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM active_sessions WHERE last_activity >= ?');
        $stmt->execute([date('Y-m-d H:i:s', time() - 28800)]);
        $activeSessions = (int)$stmt->fetchColumn();
    } catch (\Throwable $e) {
        // tabel ontbreekt op oude database
    }

    $lastActivity = null;
    try {
        $lastActivity = $pdo->query('SELECT MAX(created_at) FROM audit_log')->fetchColumn();
        $lastActivity = $lastActivity !== null && $lastActivity !== false ? (string)$lastActivity : null;
    } catch (\Throwable $e) {
        // tabel ontbreekt op oude database
    }

    $backup = backupStatus();
    $backup['last_failed'] = false;
    $backup['last_failed_at'] = null;
    try {
        // Laatste mislukte back-uppoging (context 'backup' in app_log).
        $stmt = $pdo->prepare("SELECT created_at FROM app_log WHERE level = 'error' AND context = 'backup' ORDER BY id DESC LIMIT 1");
        $stmt->execute();
        $v = $stmt->fetchColumn();
        if ($v !== false && $v !== null) {
            $backup['last_failed'] = true;
            $backup['last_failed_at'] = (string)$v;
        }
    } catch (\Throwable $e) {
        // app_log ontbreekt nog (vóór migratie 024)
    }

    // Request-context-velden bestaan niet in een CLI-run; daar worden ze zo
    // ingesteld dat ze geen (onechte) alerts veroorzaken.
    if ($isWebRequest) {
        $remoteAddr = trim((string)($_SERVER['REMOTE_ADDR'] ?? ''));
        $isLoopback = in_array($remoteAddr, ['127.0.0.1', '::1', 'localhost'], true);
        $proxyHeadersPresent = ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '') !== ''
            || ($_SERVER['HTTP_X_REAL_IP'] ?? '') !== '';
        $trustedProxyIps = array_filter(array_map('trim', explode(',', env('TRUSTED_PROXY_IPS'))));
        $https = isSecureRequest();
        $loopback = $isLoopback;
        $proxyHeaders = $proxyHeadersPresent;
        $proxyTrusted = $proxyHeadersPresent && $trustedProxyIps !== [] && in_array($remoteAddr, $trustedProxyIps, true);
    } else {
        $https = true;
        $loopback = true;
        $proxyHeaders = false;
        $proxyTrusted = false;
    }

    return [
        'version' => APP_VERSION,
        'php_version' => PHP_VERSION,
        'debug' => APP_DEBUG,
        'https' => $https,
        'loopback' => $loopback,
        'proxy_headers' => $proxyHeaders,
        'proxy_trusted' => $proxyTrusted,
        'db' => [
            'ok' => $dbOk,
            'schema_version' => $dbVersion,
            'expected_version' => $expected,
            'pending' => $pending,
            'up_to_date' => $dbOk && $pending === [],
        ],
        'credential_key_set' => $credentialKeySet,
        'errors' => [
            'last_24h' => $errors24,
            'last_7d' => $errors7d,
            'recent' => $recentErrors,
        ],
        'active_sessions' => $activeSessions,
        'last_activity' => $lastActivity,
        'usage' => usageSummary($pdo, 7),
        'requests' => requestSummary($pdo, 1),
        'backup' => $backup,
    ];
}
