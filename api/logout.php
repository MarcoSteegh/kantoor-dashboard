<?php
declare(strict_types=1);
// api/logout.php — uitloggen (skipCsrf: kan aangeroepen worden zonder token)

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

handleApiRequest(function($method, $query, $body) {
    if ($method !== 'POST') {
        return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
    }

    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000,
            $params['path'], $params['domain'],
            $params['secure'], $params['httponly']
        );
    }
    session_destroy();

    return ['ok' => true];
}, true);
