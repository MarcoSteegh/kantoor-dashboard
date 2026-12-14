<?php
declare(strict_types=1);
// api/folder-templates.php — Haal mappenstructuur templates op
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

handleApiRequest(function ($method, $query) {
    $user = requireAuth();
    if ($method !== 'GET') {
        return error('Alleen GET wordt ondersteund.');
    }

    $templateFile = __DIR__ . '/folder-templates.json';
    if (!file_exists($templateFile)) {
        return error('Template bestand niet gevonden.');
    }

    $json = file_get_contents($templateFile);
    $templates = json_decode($json, true);
    if ($templates === null) {
        return error('Ongeldige JSON in template bestand.');
    }

    return ok($templates);
});
