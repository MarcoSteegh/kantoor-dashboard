<?php
declare(strict_types=1);
// api/news.php - "Nieuw voor jou": taken en planningitems die aan de
// ingelogde gebruiker zijn toegewezen of voor hem zijn gewijzigd sinds zijn
// vorige dashboardbezoek.
//
// De GET leest én markeert in één transactie: wat is teruggegeven geldt als
// gezien. Bij een eerste bezoek (last_seen_at is NULL) geldt de afgelopen
// 7 dagen als venster, zodat een bestaande gebruiker niet jaren terugkijkt.
// Vergelijking is strikt nieuwer op seconderesolutie (DATETIME): een wijziging
// in dezelfde seconde als het bezoek duikt pas bij een volgende wijziging op.
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';

const NEWS_LIMIT = 20;
const NEWS_FIRST_VISIT_DAYS = 7;

handleApiRequest(function($method, $query, $body) {
    $user = requireAuth();
    $pdo = db();
    $userId = (int)$user['id'];

    if ($method !== 'GET') {
        return error('Methode niet toegestaan.');
    }

    $offset = max((int)($query['offset'] ?? 0), 0);

    $pdo->beginTransaction();
    try {
        $seenStmt = $pdo->prepare('SELECT last_seen_at FROM users WHERE id = ?');
        $seenStmt->execute([$userId]);
        $lastSeen = $seenStmt->fetchColumn();
        $since = ($lastSeen === false || $lastSeen === null)
            ? date('Y-m-d H:i:s', strtotime('-' . NEWS_FIRST_VISIT_DAYS . ' days'))
            : (string)$lastSeen;

        // Toegewezen taken die sinds het vorige bezoek zijn aangemaakt of
        // gewijzigd (ook hertoewijzing telt mee via updated_at). Ruwe velden;
        // labels en datumnotatie doet de frontend met de bestaande config.
        $taskStmt = $pdo->prepare("
            SELECT id, title, deadline, status, updated_at
            FROM tasks
            WHERE user_id = ? AND rejected_at IS NULL AND GREATEST(created_at, updated_at) > ?
            ORDER BY updated_at DESC
        ");
        $taskStmt->execute([$userId, $since]);
        $items = [];
        foreach ($taskStmt->fetchAll() as $row) {
            $items[] = [
                'kind' => 'task',
                'id' => (int)$row['id'],
                'title' => (string)$row['title'],
                'deadline' => $row['deadline'] ?? null,
                'status' => (string)$row['status'],
                'updated_at' => (string)$row['updated_at'],
            ];
        }

        // Toegewezen planningitems, met klantnaam voor herkenning.
        $planStmt = $pdo->prepare("
            SELECT p.id, p.type, p.year, p.deadline, p.status, p.updated_at, c.name AS client_name
            FROM planning_items p
            LEFT JOIN clients c ON c.id = p.client_id
            WHERE p.user_id = ? AND GREATEST(p.created_at, p.updated_at) > ?
            ORDER BY p.updated_at DESC
        ");
        $planStmt->execute([$userId, $since]);
        foreach ($planStmt->fetchAll() as $row) {
            $items[] = [
                'kind' => 'planning',
                'id' => (int)$row['id'],
                'type' => (string)$row['type'],
                'year' => (int)$row['year'],
                'client_name' => $row['client_name'] ?? null,
                'deadline' => $row['deadline'] ?? null,
                'status' => (string)$row['status'],
                'updated_at' => (string)$row['updated_at'],
            ];
        }

        // Teruggegeven (geweigerde) taken waarvan de ingelogde gebruiker de maker is
        $rejectedStmt = $pdo->prepare("
            SELECT t.id, t.title, t.deadline, t.status, t.updated_at, t.rejection_reason,
                   u.name AS rejected_by_name
            FROM tasks t
            LEFT JOIN users u ON u.id = t.rejected_by
            WHERE t.created_by = ? AND t.rejected_at > ?
            ORDER BY t.rejected_at DESC
        ");
        $rejectedStmt->execute([$userId, $since]);
        foreach ($rejectedStmt->fetchAll() as $row) {
            $items[] = [
                'kind' => 'rejected_task',
                'id' => (int)$row['id'],
                'title' => (string)$row['title'],
                'deadline' => $row['deadline'] ?? null,
                'status' => (string)$row['status'],
                'updated_at' => (string)$row['rejected_at'],
                'rejected_by_name' => $row['rejected_by_name'] ?? null,
                'rejection_reason' => $row['rejection_reason'] ?? null,
            ];
        }

        usort($items, static fn($a, $b) => strcmp((string)$b['updated_at'], (string)$a['updated_at']));
        $total = count($items);
        $pageItems = array_slice($items, $offset, NEWS_LIMIT);
        $hasMore = $total > $offset + NEWS_LIMIT;

        // Pas als de laatste pagina is opgehaald als gezien markeren: anders
        // vallen items voorbij NEWS_LIMIT weg zonder ooit getoond te zijn.
        if (!$hasMore) {
            $markStmt = $pdo->prepare('UPDATE users SET last_seen_at = NOW() WHERE id = ?');
            $markStmt->execute([$userId]);
        }
        $pdo->commit();

        return ok([
            'items' => $pageItems,
            'has_more' => $hasMore,
            'since' => $since,
        ]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        return error($e->getMessage());
    }
});
