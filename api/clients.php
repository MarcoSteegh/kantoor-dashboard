<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/legal-form.php';
require_once __DIR__ . '/wwft-ubo-policy.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'GET') {
        requireAuth();
        $search = trim($query['search'] ?? '');
        if ($search !== '') {
            $stmt = $pdo->prepare("SELECT id, name, client_number, birthdate, type, relation_label, legal_form, email, phone, street, house_number, addition, postcode, city, relation_manager, accountant, assistant_accountant, is_active, btw_regime FROM clients WHERE (name LIKE ? OR client_number LIKE ?) AND name IS NOT NULL AND TRIM(name) != '' AND (relation_label IS NULL OR (relation_label NOT LIKE '%employee%' AND relation_label NOT LIKE '%medewerker%')) ORDER BY name LIMIT 50");
            $stmt->execute(["%$search%", "%$search%"]);
        } else {
            $stmt = $pdo->query("SELECT id, name, client_number, birthdate, type, relation_label, legal_form, email, phone, street, house_number, addition, postcode, city, relation_manager, accountant, assistant_accountant, is_active, btw_regime FROM clients WHERE name IS NOT NULL AND TRIM(name) != '' AND (relation_label IS NULL OR (relation_label NOT LIKE '%employee%' AND relation_label NOT LIKE '%medewerker%')) ORDER BY name");
        }
        $clients = $stmt->fetchAll();
        $stmt = $pdo->query("SELECT c.id AS client_id, cc.id AS contact_id, cc.name, cc.email, cc.phone, cc.role FROM clients c LEFT JOIN client_contacts cc ON cc.client_id = c.id ORDER BY c.name, cc.name");
        $contacts = [];
        foreach ($stmt as $r) {
            $cid = (int)$r['client_id'];
            if (!isset($contacts[$cid])) $contacts[$cid] = [];
            if ($r['contact_id']) {
                $contacts[$cid][] = ['id' => (int)$r['contact_id'], 'name' => $r['name'], 'email' => $r['email'], 'phone' => $r['phone'], 'role' => $r['role']];
            }
        }
        foreach ($clients as &$c) {
            $c['id'] = (int)$c['id'];
            $c['is_active'] = (int)($c['is_active'] ?? 1);
            $c['contacts'] = $contacts[(int)$c['id']] ?? [];
        }
        return ok($clients);
    }

    requireAuth();

    if ($method === 'POST' || $method === 'PUT') {
        $name = trim($body['name'] ?? '');
        $num = trim($body['client_number'] ?? '');
        $dob = trim($body['birthdate'] ?? '');
        $legalForm = normalizeLegalForm($body['legal_form'] ?? null);
        if ($legalForm === null && $name !== '') {
            $legalForm = legalFormFromName($name);
        }
        $btwRegime = isset($body['btw_regime']) ? trim((string)$body['btw_regime']) : null;
        if ($btwRegime === '') $btwRegime = null;

        $errors = collectErrors([
            validateString($name, 'Klantnaam', 200),
            $num !== '' ? validateString($num, 'Klantnummer', 20) : null,
            $dob !== '' ? validateDateFormat($dob, 'Y-m-d', 'Geboortedatum') : null,
            $btwRegime !== null ? validateInArray($btwRegime, VALID_BTW_REGIMES, 'BTW-regime') : null,
        ]);
        if ($errors) return error($errors);
    }

    if ($method === 'POST') {
        if ($num !== '') {
            $stmt = $pdo->prepare("SELECT COUNT(*) FROM clients WHERE client_number = ?");
            $stmt->execute([$num]);
            if ((int)$stmt->fetchColumn() > 0) return error('Klantnummer bestaat al.');
        }

        $similar = findSimilarClients($pdo, $name);
        if (!empty($similar)) {
            $force = !empty($body['force']);
            if (!$force) {
                return ok(['similar_clients' => $similar, 'name' => $name]);
            }
        }
        $contacts = $body['contacts'] ?? [];
        if (!is_array($contacts)) return error('contacts moet een lijst zijn.');
        // Valideer alle contactpersonen vóór de insert: anders blijft de klant
        // achter zonder contacten wanneer er één ongeldig e-mailadres is.
        foreach ($contacts as $ct) {
            if (!is_array($ct)) return error('Ongeldige contactpersoon.');
            $cn = trim($ct['name'] ?? '');
            if ($cn === '') continue;
            if (validateEmail(trim($ct['email'] ?? ''))) {
                return error('Ongeldig e-mailadres voor contactpersoon.');
            }
        }
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("INSERT INTO clients (name, client_number, birthdate, legal_form, btw_regime) VALUES (?, ?, ?, ?, ?)");
            $stmt->execute([$name, $num ?: null, $dob ?: null, $legalForm, $btwRegime ?? 'quarter']);
            $clientId = (int)$pdo->lastInsertId();
            if (!empty($contacts)) {
                $stmt = $pdo->prepare("INSERT INTO client_contacts (client_id, name, email, phone, role) VALUES (?, ?, ?, ?, ?)");
                foreach ($contacts as $ct) {
                    $cn = trim($ct['name'] ?? '');
                    if ($cn === '') continue;
                    $email = trim($ct['email'] ?? '');
                    $phone = trim($ct['phone'] ?? '');
                    $stmt->execute([$clientId, $cn, $email, $phone ?: null, trim($ct['role'] ?? '')]);
                }
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
        return ok(['id' => $clientId]);
    }

    if ($method === 'PUT') {
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');
        $currentLegalFormStmt = $pdo->prepare('SELECT legal_form FROM clients WHERE id = ?');
        $currentLegalFormStmt->execute([$id]);
        $currentLegalForm = normalizeLegalForm($currentLegalFormStmt->fetchColumn() ?: null);
        if ($legalForm === 'eenmanszaak'
            && $currentLegalForm !== 'eenmanszaak'
            && wwftClientHasUboClaims($pdo, $id)
        ) {
            return error('De rechtsvorm kan niet naar eenmanszaak worden gewijzigd zolang een gekoppeld WWFT-dossier een UBO-structuur bevat. Leg deze eerst expliciet leeg vast.', 409);
        }
        if ($num !== '') {
            $stmt = $pdo->prepare("SELECT COUNT(*) FROM clients WHERE client_number = ? AND id != ?");
            $stmt->execute([$num, $id]);
            if ((int)$stmt->fetchColumn() > 0) return error('Klantnummer bestaat al.');
        }
        $contacts = $body['contacts'] ?? null;
        if ($contacts !== null) {
            if (!is_array($contacts)) return error('contacts moet een lijst zijn.');
            // Valideer vóór het verwijderen: een ongeldig e-mailadres mag de
            // bestaande contactpersonen niet wissen.
            foreach ($contacts as $ct) {
                if (!is_array($ct)) return error('Ongeldige contactpersoon.');
                if (trim($ct['name'] ?? '') === '') continue;
                if (validateEmail(trim($ct['email'] ?? ''))) {
                    return error('Ongeldig e-mailadres voor contactpersoon.');
                }
            }
        }
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("UPDATE clients SET name = ?, client_number = ?, birthdate = ?, legal_form = ?, btw_regime = COALESCE(?, btw_regime) WHERE id = ?");
            $stmt->execute([$name, $num ?: null, $dob ?: null, $legalForm, $btwRegime, $id]);
            if ($contacts !== null) {
                $stmt = $pdo->prepare("DELETE FROM client_contacts WHERE client_id = ?");
                $stmt->execute([$id]);
                if (!empty($contacts)) {
                    $stmt = $pdo->prepare("INSERT INTO client_contacts (client_id, name, email, phone, role) VALUES (?, ?, ?, ?, ?)");
                    foreach ($contacts as $ct) {
                        $cn = trim($ct['name'] ?? '');
                        if ($cn === '') continue;
                        $email = trim($ct['email'] ?? '');
                        $phone = trim($ct['phone'] ?? '');
                        $stmt->execute([$id, $cn, $email, $phone ?: null, trim($ct['role'] ?? '')]);
                    }
                }
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
        return ok();
    }

    if ($method === 'DELETE') {
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');
        $stmt = $pdo->prepare('SELECT id FROM wwft_dossiers WHERE client_id = ? LIMIT 1');
        $stmt->execute([$id]);
        if ($stmt->fetchColumn() !== false) {
            return error('Klant kan niet worden verwijderd zolang er een WWFT/AMLR-dossier aan gekoppeld is.', 409);
        }
        $stmt = $pdo->prepare("DELETE FROM clients WHERE id = ?");
        $stmt->execute([$id]);
        return ok();
    }

    return error('Methode niet toegestaan.');
});

function normalizeClientName(string $name): string {
    $name = strtolower(trim($name));
    $name = preg_replace('/\s+/', ' ', $name);
    $name = preg_replace('/\b(b\.?v\.?|l\.?t\.?d\.?| Holding| Group| International| NL)\b/u', '', $name);
    $name = trim($name);
    return $name;
}

function findSimilarClients(PDO $pdo, string $name): array {
    $normalized = normalizeClientName($name);
    if ($normalized === '') return [];

    $firstChar = substr($normalized, 0, 1);
    $stmt = $pdo->prepare("SELECT id, name FROM clients WHERE name LIKE ? ORDER BY name LIMIT 200");
    $stmt->execute([$firstChar . '%']);
    $candidates = $stmt->fetchAll();

    $similar = [];
    $maxLen = strlen($normalized);
    foreach ($candidates as $row) {
        $existing = normalizeClientName($row['name']);
        if (abs(strlen($existing) - $maxLen) > 5) continue;
        $distance = levenshtein($normalized, $existing, 10, 11);
        if ($distance > 5) continue;
        $cmpLen = max($maxLen, strlen($existing));
        $pct = round(1 - $distance / $cmpLen, 2);
        if ($pct >= 0.7) {
            $similar[] = ['id' => (int)$row['id'], 'name' => $row['name'], 'similarity' => $pct];
        }
    }
    usort($similar, fn($a, $b) => $b['similarity'] <=> $a['similarity']);
    return array_slice($similar, 0, 5);
}
