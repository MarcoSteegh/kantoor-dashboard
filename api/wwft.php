<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/Simplicate.php';
require_once __DIR__ . '/sync-functions.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'GET') {
        requireAuth();
        $action = $query['action'] ?? 'list';

        if ($action === 'list') {
            $sql = "SELECT d.*, c.name AS client_name
                    FROM wwft_dossiers d
                    JOIN clients c ON c.id = d.client_id";
            $params = [];
            $status = $query['status'] ?? '';
            if ($status !== '') {
                $sql .= " WHERE d.dossier_status = ?";
                $params[] = $status;
            }
            $sql .= " ORDER BY CASE d.dossier_status
                WHEN 'nieuw' THEN 1 WHEN 'in_onderzoek' THEN 2
                WHEN 'herbeoordeling' THEN 3 WHEN 'goedgekeurd' THEN 4
                WHEN 'geweigerd' THEN 5 WHEN 'verlopen' THEN 6 ELSE 7 END,
                c.name";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $rows = $stmt->fetchAll();

            $stepsStmt = $pdo->prepare("
                SELECT dossier_id,
                       COUNT(*) AS total,
                       SUM(CASE WHEN status = 'gereed' THEN 1 ELSE 0 END) AS done
                FROM wwft_steps
                GROUP BY dossier_id
            ");
            $stepsStmt->execute();
            $counts = [];
            foreach ($stepsStmt->fetchAll() as $row) {
                $counts[(int)$row['dossier_id']] = [
                    'total' => (int)$row['total'],
                    'done' => (int)$row['done'],
                ];
            }

            $dossiers = [];
            foreach ($rows as $row) {
                $item = wwftDecodeDossier($row);
                $id = (int)$row['id'];
                $item['steps_total'] = $counts[$id]['total'] ?? 8;
                $item['steps_done'] = $counts[$id]['done'] ?? 0;
                $dossiers[] = $item;
            }
            return ok($dossiers);
        }

        if ($action === 'detail') {
            $id = (int)($query['id'] ?? 0);
            if ($id <= 0) return error('Ongeldig ID.');
            $stmt = $pdo->prepare("
                SELECT d.*, c.name AS client_name, c.client_number
                FROM wwft_dossiers d
                JOIN clients c ON c.id = d.client_id
                WHERE d.id = ?
            ");
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) return error('Dossier niet gevonden.');
            $dossier = wwftDecodeDossier($row);
            $dossier['client_number'] = $row['client_number'] ?? null;

            $stepStmt = $pdo->prepare("
                SELECT id, step_number, status, completed_by, completed_at,
                       reference_folder, reference_detail, notes, data
                FROM wwft_steps
                WHERE dossier_id = ?
                ORDER BY step_number
            ");
            $stepStmt->execute([$id]);
            $steps = [];
            foreach ($stepStmt->fetchAll() as $row) {
                $steps[] = [
                    'id' => (int)$row['id'],
                    'step_number' => (int)$row['step_number'],
                    'status' => $row['status'],
                    'completed_by' => $row['completed_by'] ? (int)$row['completed_by'] : null,
                    'completed_at' => $row['completed_at'],
                    'reference_folder' => $row['reference_folder'],
                    'reference_detail' => $row['reference_detail'],
                    'notes' => $row['notes'],
                    'data' => $row['data'] !== null && $row['data'] !== '' ? json_decode($row['data'], true) : null,
                ];
            }
            $dossier['steps'] = $steps;
            return ok($dossier);
        }

        if ($action === 'simplicate') {
            $clientId = (int)($query['client_id'] ?? 0);
            if ($clientId <= 0) return error('Ongeldige klant.');
            $stmt = $pdo->prepare('SELECT id, name, simplicate_id, type, legal_form, kvk_number FROM clients WHERE id = ?');
            $stmt->execute([$clientId]);
            $client = $stmt->fetch();
            if (!$client) return error('Klant niet gevonden.');

            $result = [
                'kvk_number' => $client['kvk_number'] ?? null,
                'legal_form' => $client['legal_form'] ?? null,
            ];

            // Lokaal (via de "Sync met Simplicate") is er al voldoende: geen live call.
            $simId = $client['simplicate_id'] ?? '';
            if (trim((string)$result['kvk_number']) !== '' || ($client['type'] ?? '') !== 'organization' || $simId === '') {
                return ok($result);
            }

            // Fallback: alleen als het KvK-nummer nog leeg is live ophalen en cachen.
            try {
                $res = Simplicate::fromEnv()->getOrganizationById($simId);
                if ($res['ok']) {
                    $org = $res['data']['data'] ?? [];
                    $kvk = normalizeSimplicateKvk($org['coc_code'] ?? null);
                    $liveForm = simplicateLegalForm($org);

                    $toUpdate = [];
                    if ($kvk !== null) {
                        $result['kvk_number'] = $kvk;
                        $toUpdate[] = ['kvk_number', $kvk];
                    }
                    if ($liveForm !== null && trim((string)$result['legal_form']) === '') {
                        $result['legal_form'] = $liveForm;
                        $toUpdate[] = ['legal_form', $liveForm];
                    }
                    if ($toUpdate !== []) {
                        $set = implode(', ', array_map(fn($c) => "$c[0] = ?", $toUpdate));
                        $upd = $pdo->prepare("UPDATE clients SET $set WHERE id = ?");
                        $values = array_column($toUpdate, 1);
                        $values[] = $clientId;
                        $upd->execute($values);
                    }
                }
            } catch (\Throwable $e) {
                // Simplicate niet bereikbaar: geef de lokale waarden terug.
            }
            return ok($result);
        }

        if ($action === 'clients') {
            $stmt = $pdo->query("
                SELECT c.id, c.name, c.client_number, c.legal_form, c.type
                FROM clients c
                LEFT JOIN wwft_dossiers d ON d.client_id = c.id
                WHERE d.id IS NULL
                  AND c.name IS NOT NULL AND TRIM(c.name) <> ''
                  AND (c.relation_label IS NULL
                       OR (c.relation_label NOT LIKE '%employee%'
                           AND c.relation_label NOT LIKE '%medewerker%'))
                ORDER BY c.name
            ");
            $clients = [];
            foreach ($stmt->fetchAll() as $row) {
                $clients[] = [
                    'id' => (int)$row['id'],
                    'name' => $row['name'],
                    'client_number' => $row['client_number'],
                    'legal_form' => $row['legal_form'],
                    'type' => $row['type'],
                ];
            }
            return ok($clients);
        }

        return error('Onbekende action.');
    }

    if ($method === 'POST') {
        $user = requireAuth();
        $action = $body['action'] ?? 'create';

        if ($action === 'create') {
            $clientId = (int)($body['client_id'] ?? 0);
            $errors = collectErrors([
                $clientId > 0 ? null : 'Klant is verplicht.',
                validateExists($pdo, 'clients', 'id', $clientId, 'Klant'),
            ]);
            if ($errors) return error($errors);

            $exists = $pdo->prepare("SELECT id FROM wwft_dossiers WHERE client_id = ?");
            $exists->execute([$clientId]);
            if ($exists->fetch()) {
                return error('Voor deze klant bestaat al een WWFT/AMLR-dossier.');
            }

            $kvk = '';
            if (isset($body['kvk_number']) && is_string($body['kvk_number'])) {
                $kvk = trim($body['kvk_number']);
                $err = wwftValidateKvk($kvk !== '' ? $kvk : null);
                if ($err !== null) return error($err);
            }
            $legalForm = isset($body['legal_form']) ? trim((string)$body['legal_form']) : '';

            $stmt = $pdo->prepare("
                INSERT INTO wwft_dossiers (client_id, dossier_status, risk_class, kvk_number, legal_form, created_by)
                VALUES (?, 'nieuw', 'standaard', ?, ?, ?)
            ");
            $stmt->execute([
                $clientId,
                $kvk !== '' ? $kvk : null,
                $legalForm !== '' ? $legalForm : null,
                (int)$user['id'],
            ]);
            $id = (int)$pdo->lastInsertId();

            $stepStmt = $pdo->prepare("INSERT INTO wwft_steps (dossier_id, step_number) VALUES (?, ?)");
            for ($n = 1; $n <= WWFT_MAX_STEP; $n++) {
                $stepStmt->execute([$id, $n]);
            }

            $name = wwftClientName($pdo, $clientId);
            logAudit($pdo, 'create', 'wwft', $id, "WWFT/AMLR-dossier aangemaakt voor $name (client $clientId)", (int)$user['id']);
            return ok(['id' => $id]);
        }

        return error('Onbekende action.');
    }

    if ($method === 'PUT') {
        $user = requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');

        $stmt = $pdo->prepare("SELECT client_id FROM wwft_dossiers WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) return error('Dossier niet gevonden.');
        $clientId = (int)$existing['client_id'];

        $errors = collectErrors([
            isset($body['dossier_status']) ? validateInArray($body['dossier_status'], VALID_WWFT_STATUSES, 'Status dossier') : null,
            isset($body['risk_class']) ? validateInArray($body['risk_class'], VALID_WWFT_RISK_CLASSES, 'Risicoklasse') : null,
            isset($body['kvk_number']) ? wwftValidateKvk($body['kvk_number']) : null,
            isset($body['next_review_date']) && $body['next_review_date'] !== '' ? validateDateFormat($body['next_review_date'], 'Y-m-d', 'Volgende reviewdatum') : null,
        ]);
        if ($errors) return error($errors);

        $fields = [];
        $params = [];
        foreach (['dossier_status', 'risk_class', 'risk_override', 'risk_reason', 'kvk_number', 'legal_form', 'purpose', 'conclusion', 'decision', 'next_review_date'] as $f) {
            if (array_key_exists($f, $body)) {
                $fields[] = "$f = ?";
                $params[] = $body[$f] === '' ? null : $body[$f];
            }
        }
        if (array_key_exists('risk_factors', $body)) {
            $fields[] = "risk_factors = ?";
            $params[] = is_array($body['risk_factors']) ? json_encode($body['risk_factors']) : null;
        }

        $stepErrors = null;
        if (isset($body['steps'])) {
            if (!is_array($body['steps'])) {
                return error('steps moet een lijst zijn.');
            }
            foreach ($body['steps'] as $step) {
                $n = (int)($step['step_number'] ?? 0);
                if ($n < 1 || $n > WWFT_MAX_STEP) {
                    return error("Stap $n is ongeldig (1 t/m " . WWFT_MAX_STEP . ').');
                }
                $stepErrors = collectErrors([
                    isset($step['status']) ? validateInArray($step['status'], VALID_WWFT_STEP_STATUSES, "Status stap $n") : null,
                    isset($step['reference_folder']) && $step['reference_folder'] !== '' ? validateInArray($step['reference_folder'], VALID_WWFT_FOLDERS, "Map stap $n") : null,
                ]);
                if ($stepErrors) return error($stepErrors);
            }
        }

        $pdo->beginTransaction();
        try {
            if ($fields) {
                $fields[] = "updated_at = CURRENT_TIMESTAMP";
                $params[] = $id;
                $stmt = $pdo->prepare("UPDATE wwft_dossiers SET " . implode(', ', $fields) . " WHERE id = ?");
                $stmt->execute($params);
            }

            if (isset($body['steps'])) {
                $currentStmt = $pdo->prepare("SELECT status, completed_at FROM wwft_steps WHERE dossier_id = ? AND step_number = ?");
                $markGereed = $pdo->prepare("
                    UPDATE wwft_steps
                    SET status = ?, completed_by = ?, completed_at = ?,
                        reference_folder = ?, reference_detail = ?, notes = ?, data = ?
                    WHERE dossier_id = ? AND step_number = ?
                ");
                foreach ($body['steps'] as $step) {
                    $n = (int)$step['step_number'];
                    $newStatus = $step['status'] ?? 'open';
                    $currentStmt->execute([$id, $n]);
                    $cur = $currentStmt->fetch();
                    $prevStatus = $cur['status'] ?? 'open';
                    $completedAt = $newStatus === 'gereed'
                        ? ($prevStatus === 'gereed' ? $cur['completed_at'] : date('Y-m-d H:i:s'))
                        : null;
                    $completedBy = $newStatus === 'gereed' ? (int)$user['id'] : null;
                    $data = isset($step['data']) && is_array($step['data']) ? json_encode($step['data']) : null;
                    $markGereed->execute([
                        $newStatus,
                        $completedBy,
                        $completedAt,
                        isset($step['reference_folder']) && $step['reference_folder'] !== '' ? $step['reference_folder'] : null,
                        isset($step['reference_detail']) ? mb_substr(trim((string)$step['reference_detail']), 0, 255) : null,
                        isset($step['notes']) ? $step['notes'] : null,
                        $data,
                        $id,
                        $n,
                    ]);
                }
            }

            if (isset($body['dossier_status']) && $body['dossier_status'] === 'goedgekeurd') {
                $countStmt = $pdo->prepare("SELECT COUNT(*) FROM wwft_steps WHERE dossier_id = ? AND status = 'gereed'");
                $countStmt->execute([$id]);
                if ((int)$countStmt->fetchColumn() < WWFT_MAX_STEP) {
                    throw new RuntimeException('Een dossier kan pas worden goedgekeurd als alle ' . WWFT_MAX_STEP . ' stappen gereed zijn.');
                }
            }

            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof RuntimeException) {
                return error($e->getMessage());
            }
            throw $e;
        }

        logAudit($pdo, 'update', 'wwft', $id, "WWFT/AMLR-dossier #$id gewijzigd (client $clientId)", (int)$user['id']);
        return ok();
    }

    if ($method === 'DELETE') {
        $user = requireAdmin();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');
        $stmt = $pdo->prepare("SELECT client_id FROM wwft_dossiers WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) return error('Dossier niet gevonden.');

        $clientId = (int)$row['client_id'];
        $name = wwftClientName($pdo, $clientId);
        $del = $pdo->prepare("DELETE FROM wwft_dossiers WHERE id = ?");
        $del->execute([$id]);

        logAudit($pdo, 'delete', 'wwft', $id, "WWFT/AMLR-dossier #$id verwijderd voor $name", (int)$user['id']);
        return ok();
    }

    return error('Methode niet toegestaan.');
});

/** Normaliseer een dossierrij voor JSON-output (booleans en JSON risk_factors). */
function wwftDecodeDossier(array $row): array {
    $decoded = [];
    foreach ($row as $key => $value) {
        $decoded[$key] = $value;
    }
    $decoded['id'] = (int)$row['id'];
    $decoded['client_id'] = (int)$row['client_id'];
    $decoded['risk_override'] = (int)$row['risk_override'] === 1;
    $decoded['risk_factors'] = $row['risk_factors'] !== null && $row['risk_factors'] !== ''
        ? json_decode($row['risk_factors'], true)
        : [];
    return $decoded;
}

/** KvK-nummer: leeg of 8 cijfers (tussenruimtes en punten toegestaan). */
function wwftValidateKvk(mixed $value): ?string {
    if ($value === null || $value === '') return null;
    $clean = preg_replace('/[\s.\-]/', '', (string)$value);
    if (!preg_match('/^\d{8}$/', $clean)) {
        return 'KvK-nummer moet 8 cijfers zijn.';
    }
    return null;
}

function wwftClientName(PDO $pdo, int $clientId): string {
    $stmt = $pdo->prepare("SELECT name FROM clients WHERE id = ?");
    $stmt->execute([$clientId]);
    $name = $stmt->fetchColumn();
    return $name !== false ? (string)$name : "client $clientId";
}