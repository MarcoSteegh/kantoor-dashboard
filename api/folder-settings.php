<?php
declare(strict_types=1);

// api/folder-settings.php - Centrale submap-instellingen voor Mappenstructuur ophalen en opslaan
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/log.php';

handleApiRequest(function ($method, $query, $body) {
    $pdo = db();

    if ($method === 'GET') {
        requireAuth();

        $stmt = $pdo->query("SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN ('folder_subdir_business', 'folder_subdir_private')");
        $rows = $stmt->fetchAll(PDO::FETCH_KEY_PAIR);

        return ok([
            'business' => $rows['folder_subdir_business'] ?? 'Ondernemingen',
            'private'  => $rows['folder_subdir_private'] ?? 'Particulieren',
        ]);
    }

    if ($method === 'POST') {
        $user = requireAdmin();

        $cleanName = static function ($val, string $fallback): string {
            $str = trim((string)$val);
            if ($str === '') return $fallback;
            $parts = preg_split('/[\/\\\\]+/', $str, -1, PREG_SPLIT_NO_EMPTY);
            $last = end($parts);
            return ($last !== false && $last !== '') ? $last : $fallback;
        };

        $business = $cleanName($body['business'] ?? '', 'Ondernemingen');
        $private  = $cleanName($body['private'] ?? '', 'Particulieren');

        $stmt = $pdo->prepare('
            INSERT INTO app_settings (setting_key, setting_value)
            VALUES (:key, :val)
            ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
        ');
        $stmt->execute([':key' => 'folder_subdir_business', ':val' => $business]);
        $stmt->execute([':key' => 'folder_subdir_private',  ':val' => $private]);

        logAudit($pdo, 'folder_settings_update', 'app_settings', null, json_encode([
            'business' => $business,
            'private'  => $private,
        ]), (int)$user['id']);

        return ok([
            'business' => $business,
            'private'  => $private,
        ]);
    }

    return error('Ongeldige actie.');
});
