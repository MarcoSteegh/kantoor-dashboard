<?php
declare(strict_types=1);

function logAudit(PDO $pdo, string $action, string $entityType, ?int $entityId, string $summary): void {
    $ip = $_SERVER['REMOTE_ADDR'] ?? null;
    if ($ip === null && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $forwarded = $_SERVER['HTTP_X_FORWARDED_FOR'];
        $first = explode(',', $forwarded)[0];
        if (filter_var(trim($first), FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
            $ip = trim($first);
        }
    }
    $stmt = $pdo->prepare('INSERT INTO audit_log (action, entity_type, entity_id, summary, ip_address) VALUES (?, ?, ?, ?, ?)');
    $stmt->execute([$action, $entityType, $entityId, $summary, $ip]);
}
