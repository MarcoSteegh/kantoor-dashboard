<?php
declare(strict_types=1);
// api/tasks.php — volledige CRUD (GET, POST, PUT, DELETE)
// Authenticatie ontbreekt bewust — dit is een interne tool zonder externe exposure.
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/helpers.php';

$filename = dirname(__DIR__) . '/data/tasks.json';
$usersFile = dirname(__DIR__) . '/data/users.json';

$validStatuses = ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'];

handleApiRequest(function($method, $query, $body) use ($filename, $usersFile, $validStatuses) {
    // Batch reassign (voor herkoppelen medewerker)
    if ($method === 'POST' && ($body['action'] ?? '') === 'reassign') {
        $fromUserId = $body['from_user_id'] ?? null;
        $toUserId = $body['to_user_id'] ?? null;
        if (!$fromUserId || !$toUserId) {
            return ['ok' => false, 'error' => 'from_user_id en to_user_id zijn verplicht.'];
        }
        lockedModifyJson($filename, function($tasks) use ($fromUserId, $toUserId) {
            foreach ($tasks as &$t) {
                if ((int)$t['user_id'] === (int)$fromUserId) {
                    $t['user_id'] = (string)$toUserId;
                }
            }
            unset($t);
            return $tasks;
        });
        return ['ok' => true];
    }

    if ($method === 'POST') {
        $title = mb_substr(trim($body['title'] ?? ''), 0, 200);
        $status = $body['status'] ?? 'In voorbereiding';
        $deadline = $body['deadline'] ?? null;
        $notes = mb_substr($body['notes'] ?? '', 0, 2000);
        $user_id = $body['user_id'] ?? null;
        $dossier_id = $body['dossier_id'] ?? null;

        if (!$title || !$deadline) {
            return ['ok' => false, 'error' => 'title en deadline zijn verplicht.'];
        }
        if (!in_array($status, $validStatuses, true)) {
            return ['ok' => false, 'error' => 'Ongeldige status.'];
        }

        $newTask = null;
        lockedModifyJson($filename, function($tasks) use ($title, $status, $deadline, $notes, $user_id, $dossier_id, &$newTask) {
            $id = $tasks ? max(array_column($tasks, 'id')) + 1 : 1;
            $newTask = [
                'id' => $id,
                'title' => $title,
                'status' => $status,
                'deadline' => $deadline,
                'user_id' => $user_id,
                'notes' => $notes,
                'dossier_id' => $dossier_id
            ];
            $tasks[] = $newTask;
            return $tasks;
        });

        if (!$newTask) {
            return ['ok' => false, 'error' => 'Kon niet opslaan.'];
        }
        return ['ok' => true, 'data' => $newTask];
    }

    if ($method === 'PUT') {
        $id = $query['id'] ?? null;
        if (!$id) {
            return ['ok' => false, 'error' => 'ID ontbreekt.'];
        }

        $status = $body['status'] ?? null;
        if ($status !== null && !in_array($status, $validStatuses, true)) {
            return ['ok' => false, 'error' => 'Ongeldige status.'];
        }

        $found = false;
        lockedModifyJson($filename, function($tasks) use ($id, $body, &$found) {
            foreach ($tasks as &$t) {
                if ((int)$t['id'] === (int)$id) {
                    $t['title'] = mb_substr($body['title'] ?? $t['title'], 0, 200);
                    $t['status'] = $body['status'] ?? $t['status'];
                    $t['deadline'] = $body['deadline'] ?? $t['deadline'];
                    $t['user_id'] = $body['user_id'] ?? $t['user_id'];
                    $t['notes'] = mb_substr($body['notes'] ?? $t['notes'], 0, 2000);
                    if (array_key_exists('dossier_id', $body)) {
                        $t['dossier_id'] = $body['dossier_id'];
                    }
                    $found = true;
                    break;
                }
            }
            unset($t);
            return $tasks;
        });

        if (!$found) {
            return ['ok' => false, 'error' => 'Taak niet gevonden.'];
        }
        return ['ok' => true];
    }

    if ($method === 'DELETE') {
        $id = $query['id'] ?? null;
        if (!$id) {
            return ['ok' => false, 'error' => 'ID ontbreekt.'];
        }

        $found = false;
        lockedModifyJson($filename, function($tasks) use ($id, &$found) {
            $count = count($tasks);
            $tasks = array_values(array_filter($tasks, fn($t) => (int)$t['id'] !== (int)$id));
            $found = count($tasks) !== $count;
            return $tasks;
        });

        if (!$found) {
            return ['ok' => false, 'error' => 'Taak niet gevonden.'];
        }
        return ['ok' => true];
    }

    // GET — taken ophalen (met verrijkte data)
    $users = lockedReadJson($usersFile);
    $userMap = array_column($users, 'name', 'id');
    $tasks = lockedReadJson($filename);

    if (isset($query['dossier_id']) && $query['dossier_id'] !== '') {
        $filterId = $query['dossier_id'];
        $tasks = array_values(array_filter($tasks, fn($t) => ($t['dossier_id'] ?? null) === $filterId));
    }

    $enrichedTasks = array_map(function ($t) use ($userMap) {
        $t['user'] = $userMap[$t['user_id']] ?? 'Onbekend';
        return $t;
    }, $tasks);

    return ['ok' => true, 'data' => $enrichedTasks];
});
