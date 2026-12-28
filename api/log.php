<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

function getClientIp(): string {
    $remoteAddr = trim($_SERVER['REMOTE_ADDR'] ?? '');
    if ($remoteAddr === '') {
        return '';
    }

    $trustedProxyIps = array_filter(array_map(static fn(string $ip): string => strtolower(trim($ip)), explode(',', env('TRUSTED_PROXY_IPS'))));
    if ($trustedProxyIps === [] || !in_array(strtolower($remoteAddr), $trustedProxyIps, true)) {
        return $remoteAddr;
    }

    $forwardedFor = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
    if ($forwardedFor !== '') {
        foreach (explode(',', $forwardedFor) as $candidate) {
            $candidate = trim($candidate);
            if ($candidate !== '' && filter_var($candidate, FILTER_VALIDATE_IP)) {
                return $candidate;
            }
        }
    }

    $realIp = trim($_SERVER['HTTP_X_REAL_IP'] ?? '');
    if ($realIp !== '' && filter_var($realIp, FILTER_VALIDATE_IP)) {
        return $realIp;
    }

    return $remoteAddr;
}

function logAudit(PDO $pdo, string $action, string $entityType, ?int $entityId, string $summary, ?int $userId = null): void {
    $ip = getClientIp() ?: null;
    $stmt = $pdo->prepare('INSERT INTO audit_log (action, entity_type, entity_id, user_id, summary, ip_address) VALUES (?, ?, ?, ?, ?, ?)');
    $stmt->execute([$action, $entityType, $entityId, $userId, $summary, $ip]);
}

/** Leg een toepassingsfout vast in app_log; schrijft daarnaast altijd naar de PHP error_log. */
function logAppError(string $message, string $context = '', ?int $userId = null): void {
    try {
        $pdo = db();
        $stmt = $pdo->prepare('INSERT INTO app_log (level, message, context, user_id, ip_address) VALUES (?, ?, ?, ?, ?)');
        $stmt->execute([
            'error',
            substr($message, 0, 4000),
            $context !== '' ? substr($context, 0, 255) : null,
            $userId,
            getClientIp() ?: null,
        ]);
    } catch (\Throwable $e) {
        // Tabel ontbreekt nog (vóór migratie) of DB niet bereikbaar: niets kapotmaken.
    }
    error_log(($context !== '' ? "[$context] " : '') . $message);
}
