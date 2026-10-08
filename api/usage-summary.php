<?php
declare(strict_types=1);
// api/usage-summary.php — gedeelde aggregatie voor gebruiksstatistieken
// (welke modules/tabs zijn bezocht). Wordt gebruikt door api/usage.php (GET)
// en api/health.php. De tabel kan ontbreken vóór migratie 025: dan wordt een
// leeg resultaat teruggegeven.

require_once __DIR__ . '/db.php';

const VALID_USAGE_MODES = ['dashboard', 'planning', 'dossiers', 'mappenstructuur', 'templates', 'credentials', 'ai', 'wwft'];

/**
 * Tel modulebezoeken van de afgelopen `$days` dagen.
 *
 * @return array{days:int,total:int,by_mode:array<int,array{mode:string,count:int}>,by_user:array<int,array{name:string,count:int}>}
 */
function usageSummary(PDO $pdo, int $days = 7): array {
    $empty = ['days' => $days, 'total' => 0, 'by_mode' => [], 'by_user' => []];
    try {
        $since = date('Y-m-d H:i:s', time() - max(1, $days) * 86400);

        $stmt = $pdo->prepare('SELECT mode, COUNT(*) AS cnt FROM usage_log WHERE created_at >= ? GROUP BY mode ORDER BY cnt DESC, mode');
        $stmt->execute([$since]);
        $byMode = $stmt->fetchAll();

        // u.name meegruppelen: MySQL 8 draait standaard met ONLY_FULL_GROUP_BY en
        // weigert dan een SELECT-kolom die niet in de GROUP BY staat. De groep is
        // user_id, dus de naam hoort daar semantisch bij. De catch hieronder
        // slokte de fout vroeger stilzwijgend en gaf een leeg overzicht terug.
        $stmt = $pdo->prepare(
            'SELECT u.name, COUNT(*) AS cnt FROM usage_log ul
             LEFT JOIN users u ON u.id = ul.user_id
             WHERE ul.created_at >= ?
             GROUP BY ul.user_id, u.name
             ORDER BY cnt DESC
             LIMIT 8'
        );
        $stmt->execute([$since]);
        $byUser = $stmt->fetchAll();

        $stmt = $pdo->prepare('SELECT COUNT(*) FROM usage_log WHERE created_at >= ?');
        $stmt->execute([$since]);
        $total = (int)$stmt->fetchColumn();

        return [
            'days' => $days,
            'total' => $total,
            'by_mode' => array_map(
                static fn(array $r): array => ['mode' => (string)($r['mode'] ?? ''), 'count' => (int)$r['cnt']],
                $byMode
            ),
            'by_user' => array_map(
                static fn(array $r): array => ['name' => (string)($r['name'] ?? 'onbekend'), 'count' => (int)$r['cnt']],
                $byUser
            ),
        ];
    } catch (\Throwable $e) {
        // Alleen een ontbrekende tabel (vóór migratie 025) mag een leeg
        // resultaat geven. Elke andere fout is een echte bug en moet zichtbaar
        // blijven: anders levert een stuk SQL dat MySQL 8 weigert stilzwijgend
        // een leeg dashboard op in plaats van een fout.
        $code = (int)($e instanceof PDOException ? ($e->errorInfo[1] ?? 0) : 0);
        if ($code === 1146 || $code === 1045) { // 1146 = table not exists
            return $empty;
        }
        throw $e;
    }
}
