<?php
declare(strict_types=1);
// api/request-summary.php — gedeelde aggregatie voor request-logging met
// timing (api/request_log, migratie 028). Wordt gebruikt door api/health.php
// om per-endpoint response-tijden te tonen. De tabel kan ontbreken vóór
// migratie 028: dan wordt een leeg resultaat teruggegeven.

require_once __DIR__ . '/db.php';

/**
 * Vat API-requests van de afgelopen `$days` dagen samen.
 *
 * @return array{days:int,total:int,avg_duration_ms:int,max_duration_ms:int,by_endpoint:array<int,array{endpoint:string,count:int,avg_duration_ms:int,max_duration_ms:int}>,slowest:array<int,array{endpoint:string,method:string,status:int,duration_ms:int,user_name:?string,created_at:string}>}
 */
function requestSummary(PDO $pdo, int $days = 1): array {
    $empty = ['days' => $days, 'total' => 0, 'avg_duration_ms' => 0, 'max_duration_ms' => 0, 'by_endpoint' => [], 'slowest' => []];
    try {
        $since = date('Y-m-d H:i:s', time() - max(1, $days) * 86400);

        $stmt = $pdo->prepare('SELECT COUNT(*), COALESCE(ROUND(AVG(duration_ms)), 0), COALESCE(MAX(duration_ms), 0) FROM request_log WHERE created_at >= ?');
        $stmt->execute([$since]);
        [$total, $avg, $max] = $stmt->fetch(PDO::FETCH_NUM);

        $stmt = $pdo->prepare(
            'SELECT endpoint, COUNT(*) AS cnt, COALESCE(ROUND(AVG(duration_ms)), 0) AS avg_ms, MAX(duration_ms) AS max_ms
             FROM request_log WHERE created_at >= ?
             GROUP BY endpoint ORDER BY cnt DESC, avg_ms DESC'
        );
        $stmt->execute([$since]);
        $byEndpoint = $stmt->fetchAll();

        $stmt = $pdo->prepare(
            'SELECT rl.endpoint, rl.method, rl.status, rl.duration_ms, u.name AS user_name, rl.created_at
             FROM request_log rl
             LEFT JOIN users u ON u.id = rl.user_id
             WHERE rl.created_at >= ?
             ORDER BY rl.duration_ms DESC
             LIMIT 5'
        );
        $stmt->execute([$since]);
        $slowest = $stmt->fetchAll();

        return [
            'days' => $days,
            'total' => (int)$total,
            'avg_duration_ms' => (int)$avg,
            'max_duration_ms' => (int)$max,
            'by_endpoint' => array_map(
                static fn(array $r): array => [
                    'endpoint' => (string)$r['endpoint'],
                    'count' => (int)$r['cnt'],
                    'avg_duration_ms' => (int)$r['avg_ms'],
                    'max_duration_ms' => (int)$r['max_ms'],
                ],
                $byEndpoint
            ),
            'slowest' => array_map(
                static fn(array $r): array => [
                    'endpoint' => (string)($r['endpoint'] ?? ''),
                    'method' => (string)($r['method'] ?? 'GET'),
                    'status' => (int)($r['status'] ?? 0),
                    'duration_ms' => (int)($r['duration_ms'] ?? 0),
                    'user_name' => ($r['user_name'] ?? null) !== null ? (string)$r['user_name'] : null,
                    'created_at' => (string)($r['created_at'] ?? ''),
                ],
                $slowest
            ),
        ];
    } catch (\Throwable $e) {
        // request_log ontbreekt nog (vóór migratie 028): leeg resultaat.
        return $empty;
    }
}
