<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'GET') {
        requireAuth();
        $search = trim($query['search'] ?? '');
        if ($search !== '') {
            $stmt = $pdo->prepare("SELECT id, name, client_number, kvk_number FROM clients WHERE name LIKE ? OR client_number LIKE ? ORDER BY name LIMIT 50");
            $stmt->execute(["%$search%", "%$search%"]);
        } else {
            $stmt = $pdo->query("SELECT id, name, client_number, kvk_number FROM clients ORDER BY name");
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
    if (mb_strlen($name) > 200) return ['ok' => false, 'error' => 'Klantnaam mag maximaal 200 tekens bevatten.'];

    $num = trim($body['client_number'] ?? '');
    $kvk = trim($body['kvk_number'] ?? '');
    if (mb_strlen($num) > 20) return ['ok' => false, 'error' => 'Klantnummer mag maximaal 20 tekens bevatten.'];
    if ($kvk !== '' && !preg_match('/^\d{8}$/', $kvk)) return ['ok' => false, 'error' => 'KVK-nummer moet uit 8 cijfers bestaan.'];

    if ($method === 'POST') {
        if ($num !== '') {
            $stmt = $pdo->prepare("SELECT COUNT(*) FROM clients WHERE client_number = ?");
            $stmt->execute([$num]);
            if ((int)$stmt->fetchColumn() > 0) return ['ok' => false, 'error' => 'Klantnummer bestaat al.'];
        }
        $stmt = $pdo->prepare("INSERT INTO clients (name, client_number, kvk_number) VALUES (?, ?, ?)");
        $stmt->execute([$name, $num ?: null, $kvk]);
        $clientId = (int)$pdo->lastInsertId();
        $contacts = $body['contacts'] ?? [];
        if (!empty($contacts)) {
            $stmt = $pdo->prepare("INSERT INTO client_contacts (client_id, name, email, role) VALUES (?, ?, ?, ?)");
            foreach ($contacts as $ct) {
                $cn = trim($ct['name'] ?? '');
                if ($cn === '') continue;
                $email = trim($ct['email'] ?? '');
                if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) return ['ok' => false, 'error' => 'Ongeldig e-mailadres voor contactpersoon.'];
                $stmt->execute([$clientId, $cn, $email, trim($ct['role'] ?? '')]);
            }
        }
        return ['ok' => true, 'id' => $clientId];
    }

    if ($method === 'PUT') {
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return ['ok' => false, 'error' => 'Ongeldig ID.'];
        $num = trim($body['client_number'] ?? '');
        $kvk = trim($body['kvk_number'] ?? '');
        if ($num !== '') {
            $stmt = $pdo->prepare("SELECT COUNT(*) FROM clients WHERE client_number = ? AND id != ?");
            $stmt->execute([$num, $id]);
            if ((int)$stmt->fetchColumn() > 0) return ['ok' => false, 'error' => 'Klantnummer bestaat al.'];
        }
        if ($kvk !== '' && !preg_match('/^\d{8}$/', $kvk)) return ['ok' => false, 'error' => 'KVK-nummer moet uit 8 cijfers bestaan.'];
        $stmt = $pdo->prepare("UPDATE clients SET name = ?, client_number = ?, kvk_number = ? WHERE id = ?");
        $stmt->execute([$name, $num ?: null, $kvk, $id]);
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
