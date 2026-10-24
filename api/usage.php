<?php
declare(strict_types=1);
// api/usage.php — gebruiksstatistieken.
// POST: registreert een modulebezoek (fire-and-forget vanuit de frontend;
//       uitgezonderd van de per-gebruiker rate limit, want dit is logverkeer).
// GET : overzicht per module/gebruiker (alleen beheerders).

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/usage-summary.php';

handleApiRequest(function ($method, $query, $body) {
    $pdo = db();

    if ($method === 'POST') {
        $user = requireAuth();

        $mode = trim((string)($body['mode'] ?? ''));
        if ($mode === '' || !in_array($mode, VALID_USAGE_MODES, true)) {
            return error('Ongeldige module.');
        }
        $viewId = isset($body['view_id']) ? trim((string)$body['view_id']) : '';
        if ($viewId === '') {
            $viewId = $mode;
        }
        // view_id is an identifier, so byte-safe truncation is sufficient and
        // does not require the optional mbstring extension on XAMPP.
        if (strlen($viewId) > 50) {
            $viewId = substr($viewId, 0, 50);
        }

        $stmt = $pdo->prepare('INSERT INTO usage_log (user_id, mode, view_id) VALUES (?, ?, ?)');
        $stmt->execute([(int)$user['id'], $mode, $viewId]);

        // Bezoeken ouder dan de bewaartermijn opruimen (steekproefsgewijs,
        // zodat dit logverkeer geen dure cleanup per request meebrengt).
        if (random_int(1, 100) === 1) {
            cleanupOldRecords($pdo, 'usage_log');
        }

        return ok();
    }

    if ($method === 'GET') {
        requireAdmin();
        $days = isset($query['days']) ? min(90, max(1, (int)$query['days'])) : 7;
        return ok(usageSummary($pdo, $days));
    }

    return error('Methode niet toegestaan.');
}, false, true);
