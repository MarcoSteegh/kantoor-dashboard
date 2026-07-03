<?php
declare(strict_types=1);
// api/me.php — huidige gebruiker ophalen (geen 401, altijd 200)

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

handleApiRequest(function($method, $query, $body) {
    $user = getSessionUser();
    ensureCsrfToken();

    if ($user === null) {
        return ['ok' => false, 'error' => 'Niet ingelogd.'];
    }

    return [
        'ok' => true,
        'user' => [
            'id' => $user['id'],
            'name' => $user['name'],
            'role' => $user['role'],
            'csrf_token' => $_SESSION['csrf_token']
        ]
    ];
});
