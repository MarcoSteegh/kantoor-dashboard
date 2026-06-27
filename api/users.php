<?php
declare(strict_types=1);
// Authenticatie ontbreekt bewust — dit is een interne tool zonder externe exposure.
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/helpers.php';

$filename = dirname(__DIR__) . '/data/users.json';

handleApiRequest(function($method, $query, $body) use ($filename) {
    if ($method === 'GET') {
        return ['ok' => true, 'data' => lockedReadJson($filename)];
    }

    if ($method === 'POST') {
        $name = trim($body['name'] ?? '');
        if (!$name) {
            return ['ok' => false, 'error' => 'Naam is verplicht.'];
        }
        if (mb_strlen($name) > 100) {
            return ['ok' => false, 'error' => 'Naam mag maximaal 100 tekens bevatten.'];
        }

        lockedModifyJson($filename, function($users) use ($name) {
            $id = $users ? max(array_column($users, 'id')) + 1 : 1;
            $users[] = ['id' => $id, 'name' => $name];
            return $users;
        });

        return ['ok' => true];
    }

    if ($method === 'DELETE') {
        $id = $query['id'] ?? null;
        if (!$id) {
            return ['ok' => false, 'error' => 'ID ontbreekt.'];
        }

        $found = false;
        lockedModifyJson($filename, function($users) use ($id, &$found) {
            $count = count($users);
            $users = array_values(array_filter($users, fn($u) => (int)$u['id'] !== (int)$id));
            $found = count($users) !== $count;
            return $users;
        });

        if (!$found) {
            return ['ok' => false, 'error' => 'Medewerker niet gevonden.'];
        }
        return ['ok' => true];
    }

    return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
});
