<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'GET') {
        $search = trim($query['search'] ?? '');
        if ($search !== '') {
            $stmt = $pdo->prepare("SELECT id, name, kvk_number FROM clients WHERE name LIKE ? ORDER BY name LIMIT 50");
            $stmt->execute(["%$search%"]);
        } else {
            $stmt = $pdo->query("SELECT id, name, kvk_number FROM clients ORDER BY name");
        }
        $clients = $stmt->fetchAll();
        $stmt = $pdo->query("SELECT c.id AS client_id, cc.id AS contact_id, cc.name, cc.email, cc.role FROM clients c LEFT JOIN client_contacts cc ON cc.client_id = c.id ORDER BY c.name, cc.name");
        $contacts = [];
        foreach ($stmt as $r) {
            $cid = (int)$r['client_id'];
            if (!isset($contacts[$cid])) $contacts[$cid] = [];
            if ($r['contact_id']) {
                $contacts[$cid][] = ['id' => (int)$r['contact_id'], 'name' => $r['name'], 'email' => $r['email'], 'role' => $r['role']];
            }
        }
        foreach ($clients as &$c) {
            $c['id'] = (int)$c['id'];
            $c['contacts'] = $contacts[(int)$c['id']] ?? [];
        }
        return ['ok' => true, 'data' => $clients];
    }

    requireAdmin();
    $name = trim($body['name'] ?? '');
    if ($name === '') return ['ok' => false, 'error' => 'Klantnaam is verplicht.'];

    if ($method === 'POST') {
        $kvk = trim($body['kvk_number'] ?? '');
        $stmt = $pdo->prepare("INSERT INTO clients (name, kvk_number) VALUES (?, ?)");
        $stmt->execute([$name, $kvk]);
        $clientId = (int)$pdo->lastInsertId();
        $contacts = $body['contacts'] ?? [];
        if (!empty($contacts)) {
            $stmt = $pdo->prepare("INSERT INTO client_contacts (client_id, name, email, role) VALUES (?, ?, ?, ?)");
            foreach ($contacts as $ct) {
                $cn = trim($ct['name'] ?? '');
                if ($cn === '') continue;
                $stmt->execute([$clientId, $cn, trim($ct['email'] ?? ''), trim($ct['role'] ?? '')]);
            }
        }
        return ['ok' => true, 'id' => $clientId];
    }

    if ($method === 'PUT') {
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return ['ok' => false, 'error' => 'Ongeldig ID.'];
        $kvk = trim($body['kvk_number'] ?? '');
        $stmt = $pdo->prepare("UPDATE clients SET name = ?, kvk_number = ? WHERE id = ?");
        $stmt->execute([$name, $kvk, $id]);
        return ['ok' => true];
    }

    if ($method === 'DELETE') {
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return ['ok' => false, 'error' => 'Ongeldig ID.'];
        $stmt = $pdo->prepare("DELETE FROM clients WHERE id = ?");
        $stmt->execute([$id]);
        return ['ok' => true];
    }

    return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
});
