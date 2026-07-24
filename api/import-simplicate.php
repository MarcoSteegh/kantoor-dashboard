<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';

handleApiRequest(function($method, $query, $body) {
    if ($method !== 'POST') return error('Alleen POST toegestaan.');

    requireAuth();
    $pdo = db();

    $records = $body['records'] ?? [];
    if (empty($records) || !is_array($records)) {
        return error('Geen records meegegeven.');
    }

    $created = 0;
    $updated = 0;
    $deactivated = 0;

    foreach ($records as $record) {
        $simplicateId = trim($record['simplicate_id'] ?? '');
        $name = trim($record['name'] ?? '');
        if ($simplicateId === '' || $name === '') continue;

        $existing = null;
        $stmt = $pdo->prepare("SELECT id FROM clients WHERE simplicate_id = ?");
        $stmt->execute([$simplicateId]);
        $existing = $stmt->fetch();

        $isActive = (int)($record['is_active'] ?? 1);

        if ($existing) {
            $stmt = $pdo->prepare("UPDATE clients SET name = ?, first_name = ?, last_name_prefix = ?, last_name = ?, street = ?, house_number = ?, addition = ?, postcode = ?, city = ?, is_active = ?, synced_at = NOW() WHERE simplicate_id = ?");
            $stmt->execute([
                $name,
                $record['first_name'] ?? '',
                $record['last_name_prefix'] ?? '',
                $record['last_name'] ?? '',
                $record['street'] ?? '',
                $record['house_number'] ?? '',
                $record['addition'] ?? '',
                $record['postcode'] ?? '',
                $record['city'] ?? '',
                $isActive,
                $simplicateId,
            ]);
            $updated++;
        } else {
            $stmt = $pdo->prepare("INSERT INTO clients (simplicate_id, name, first_name, last_name_prefix, last_name, street, house_number, addition, postcode, city, is_active, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
            $stmt->execute([
                $simplicateId,
                $name,
                $record['first_name'] ?? '',
                $record['last_name_prefix'] ?? '',
                $record['last_name'] ?? '',
                $record['street'] ?? '',
                $record['house_number'] ?? '',
                $record['addition'] ?? '',
                $record['postcode'] ?? '',
                $record['city'] ?? '',
                $isActive,
            ]);
            $created++;
        }

        $email = trim($record['email'] ?? '');
        $phone = trim($record['phone'] ?? '');
        if ($email !== '' || $phone !== '') {
            $clientId = $existing ? (int)$existing['id'] : (int)$pdo->lastInsertId();
            $stmt = $pdo->prepare("SELECT id FROM client_contacts WHERE client_id = ? AND name = ?");
            $stmt->execute([$clientId, $name]);
            $contact = $stmt->fetch();
            if ($contact) {
                $stmt = $pdo->prepare("UPDATE client_contacts SET email = ?, phone = ? WHERE id = ?");
                $stmt->execute([$email, $phone ?: null, $contact['id']]);
            } else {
                $stmt = $pdo->prepare("INSERT INTO client_contacts (client_id, name, email, phone, role) VALUES (?, ?, ?, ?, 'Relatie')");
                $stmt->execute([$clientId, $name, $email, $phone ?: null]);
            }
        }
    }

    $stmt = $pdo->query("SELECT COUNT(*) FROM clients WHERE simplicate_id IS NOT NULL AND is_active = 0");
    $deactivated = (int)$stmt->fetchColumn();

    logAudit($pdo, 'import', 'simplicate', null, "Simplicate sync: $created aangemaakt, $updated bijgewerkt");

    return ok(['created' => $created, 'updated' => $updated, 'deactivated' => $deactivated, 'total' => count($records)]);
});
