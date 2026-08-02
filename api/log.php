<?php
declare(strict_types=1);

function getClientIp(): string {
    $remoteAddr = trim($_SERVER['REMOTE_ADDR'] ?? '');
    if ($remoteAddr === '') {
        return '';
    }

    $trustedProxyIps = array_filter(array_map('trim', explode(',', getenv('TRUSTED_PROXY_IPS') ?: '')));
    if ($trustedProxyIps === [] || !in_array($remoteAddr, $trustedProxyIps, true)) {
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
