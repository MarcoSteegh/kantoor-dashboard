<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/legal-form.php';

handleApiRequest(function($method, $query, $body) {
    $pdo = db();

    if ($method === 'GET') {
        requireAuth();
        $action = $query['action'] ?? 'list';

        if ($action === 'list') {
            $year = isset($query['year']) && $query['year'] !== '' ? (int)$query['year'] : null;
            $userId = isset($query['user_id']) ? (int)$query['user_id'] : null;
            $clientId = isset($query['client_id']) ? (int)$query['client_id'] : null;
            $status = $query['status'] ?? '';

            // Bij een expliciete client_id zonder jaar worden alle jaren van die
            // klant geleverd (voor "Alle jaren" in klantdetails); anders blijft
            // het huidige jaar de standaard.
            $conditions = [];
            $params = [];
            if ($year !== null) {
                $conditions[] = 'pi.year = ?';
                $params[] = $year;
            } elseif (!$clientId) {
                $conditions[] = 'pi.year = ?';
                $params[] = (int)date('Y');
            }

            if ($userId) {
                $conditions[] = 'pi.user_id = ?';
                $params[] = $userId;
            }
            if ($clientId) {
                $conditions[] = 'pi.client_id = ?';
                $params[] = $clientId;
            }
            if ($status !== '') {
                $conditions[] = 'pi.status = ?';
                $params[] = $status;
            }

            $sql = "SELECT pi.*, c.name AS client_name FROM planning_items pi JOIN clients c ON c.id = pi.client_id";
            if ($conditions) $sql .= ' WHERE ' . implode(' AND ', $conditions);
            $sql .= " ORDER BY pi.deadline";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $items = $stmt->fetchAll();
            foreach ($items as &$item) {
                $item['id'] = (int)$item['id'];
                $item['client_id'] = (int)$item['client_id'];
                $item['user_id'] = $item['user_id'] ? (int)$item['user_id'] : null;
                $item['year'] = (int)$item['year'];
            }
            return ok($items);
        }

        if ($action === 'users') {
            $year = (int)($query['year'] ?? date('Y'));
            $stmt = $pdo->prepare("
                SELECT u.id, u.name, COUNT(pi.id) AS count 
                FROM users u 
                LEFT JOIN planning_items pi ON pi.user_id = u.id AND pi.year = ?
                GROUP BY u.id, u.name 
                ORDER BY u.name
            ");
            $stmt->execute([$year]);
            $users = $stmt->fetchAll();
            foreach ($users as &$u) {
                $u['id'] = (int)$u['id'];
                $u['count'] = (int)$u['count'];
            }
            return ok($users);
        }

        if ($action === 'clients') {
            $year = (int)($query['year'] ?? date('Y'));
            $userId = isset($query['user_id']) ? (int)$query['user_id'] : null;

            $sql = "SELECT DISTINCT c.id, c.name, c.client_number FROM clients c 
                    JOIN planning_items pi ON pi.client_id = c.id AND pi.year = ?";
            $params = [$year];
            if ($userId) {
                $sql .= " AND pi.user_id = ?";
                $params[] = $userId;
            }
            $sql .= " ORDER BY c.name";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $clients = $stmt->fetchAll();
            foreach ($clients as &$c) {
                $c['id'] = (int)$c['id'];
            }
            return ok($clients);
        }

        return error('Onbekende action.');
    }

    if ($method === 'POST') {
        $user = requireAuth();
        $action = $body['action'] ?? 'create';

        if ($action === 'batch_create') {
            return batchCreatePlanning($pdo, $user, $body);
        }

        if ($action === 'batch_preview') {
            return batchPreviewPlanning($pdo, $body);
        }

        $clientId = (int)($body['client_id'] ?? 0);
        $year = (int)($body['year'] ?? (int)date('Y'));
        $type = $body['type'] ?? '';
        $userId = isset($body['user_id']) ? (int)$body['user_id'] : null;
        $deadline = trim($body['deadline'] ?? '');
        $status = $body['status'] ?? 'open';

        $errors = collectErrors([
            $clientId > 0 ? null : 'Klant is verplicht.',
            validateInArray($type, VALID_PLANNING_TYPES, 'Type'),
            validateInArray($status, VALID_PLANNING_STATUSES, 'Status'),
        ]);
        if ($errors) return error($errors);
        // Ontbreekt de deadline, dan geldt de fiscale standaarddeadline voor dit type/jaar.
        if ($deadline === '') $deadline = planningDefaultDeadline($type, $year);

        $clientStmt = $pdo->prepare('SELECT is_active FROM clients WHERE id = ?');
        $clientStmt->execute([$clientId]);
        $clientActive = $clientStmt->fetchColumn();
        if ($clientActive === false) return error('Klant niet gevonden.', 404);
        if ((int)$clientActive === 0) {
            return error('Gedeactiveerde klant kan geen nieuw planningitem krijgen.', 409);
        }

        try {
            $stmt = $pdo->prepare("INSERT INTO planning_items (client_id, year, type, user_id, deadline, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([$clientId, $year, $type, $userId, $deadline, $status, $body['notes'] ?? '']);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                return error('Er bestaat al een planningitem voor deze klant, dit type en dit jaar.');
            }
            throw $e;
        }
        $id = (int)$pdo->lastInsertId();

        logAudit($pdo, 'create', 'planning', $id, "Planningitem $type voor client $clientId ($year) aangemaakt", (int)$user['id']);

        return ok(['id' => $id]);
    }

    if ($method === 'PUT') {
        $user = requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');

        $errors = collectErrors([
            isset($body['type']) ? validateInArray($body['type'], VALID_PLANNING_TYPES, 'Type') : null,
            isset($body['status']) ? validateInArray($body['status'], VALID_PLANNING_STATUSES, 'Status') : null,
        ]);
        if ($errors) return error($errors);

        $fields = [];
        $params = [];
        foreach (['client_id', 'year', 'type', 'user_id', 'deadline', 'status', 'notes'] as $f) {
            if ($f === 'user_id') {
                // null moet expliciet door kunnen om een toewijzing te wissen;
                // isset() slaat null over.
                if (array_key_exists('user_id', $body)) {
                    $uid = $body['user_id'];
                    $fields[] = 'user_id = ?';
                    $params[] = (is_numeric($uid) && (int)$uid > 0) ? (int)$uid : null;
                }
                continue;
            }
            if (isset($body[$f])) {
                $fields[] = "$f = ?";
                $params[] = $body[$f];
            }
        }
        if (empty($fields)) return error('Geen velden om te wijzigen.');
        $params[] = $id;
        try {
            $stmt = $pdo->prepare("UPDATE planning_items SET " . implode(', ', $fields) . " WHERE id = ?");
            $stmt->execute($params);
        } catch (\PDOException $e) {
            if ($e->getCode() === '23000') {
                return error('Er bestaat al een planningitem voor deze klant, dit type en dit jaar.');
            }
            throw $e;
        }

        logAudit($pdo, 'update', 'planning', $id, "Planningitem #$id gewijzigd", (int)$user['id']);

        return ok();
    }

    if ($method === 'DELETE') {
        $user = requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');
        $stmt = $pdo->prepare("DELETE FROM planning_items WHERE id = ?");
        $stmt->execute([$id]);

        logAudit($pdo, 'delete', 'planning', $id, "Planningitem #$id verwijderd", (int)$user['id']);

        return ok();
    }

    return error('Methode niet toegestaan.');
});

/** Standaard deadline per planningtype voor een gegeven jaar. */
function planningDefaultDeadline(string $type, int $year): string {
    if (preg_match('/^btw_m(\d{2})$/', $type, $m)) {
        $month = (int)$m[1];
        if ($month < 1 || $month > 12) {
            throw new InvalidArgumentException('Onbekend BTW-maandtype: ' . $type);
        }
        $nextMonth = $month === 12 ? 1 : $month + 1;
        $nextYear = $month === 12 ? $year + 1 : $year;
        $lastDay = (int)date('t', mktime(0, 0, 0, $nextMonth, 1, $nextYear));
        return sprintf('%04d-%02d-%02d', $nextYear, $nextMonth, $lastDay);
    }

    return match ($type) {
        'jaarrekening' => sprintf('%04d-05-31', $year),
        'deponering'   => sprintf('%04d-12-31', $year),
        'ib'           => sprintf('%04d-05-01', $year + 1),
        'vpb'          => sprintf('%04d-06-01', $year + 1),
        'btw_q1'       => sprintf('%04d-04-30', $year),
        'btw_q2'       => sprintf('%04d-07-31', $year),
        'btw_q3'       => sprintf('%04d-10-31', $year),
        'btw_q4'       => sprintf('%04d-01-31', $year + 1),
        'btw_jaar'     => sprintf('%04d-03-31', $year + 1),
        default        => throw new InvalidArgumentException('Onbekend planningtype: ' . $type),
    };
}

/** Stel het te genereren plan samen (klanten x types) zonder te schrijven. */
function btwTypesForRegime(string $regime): array {
    return match ($regime) {
        'month' => ['btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12'],
        'quarter' => ['btw_q1','btw_q2','btw_q3','btw_q4'],
        'year' => ['btw_jaar'],
        default => [],
    };
}

function planBatchItems(PDO $pdo, array $body): array {
    $year = (int)($body['year'] ?? (int)date('Y'));
    $clientType = trim((string)($body['client_type'] ?? ''));
    $assign = (string)($body['assign'] ?? 'client');
    $userId = isset($body['user_id']) ? (int)$body['user_id'] : null;
    $rawTypes = $body['types'] ?? [];
    $deadlines = $body['deadlines'] ?? [];
    $btwRegimeMode = isset($body['btw_regime']) ? trim((string)$body['btw_regime']) : null;
    $clientId = isset($body['client_id']) ? (int)$body['client_id'] : 0;
    $updateBtwDeadlines = !empty($body['update_btw_deadlines']);

    if (!is_array($rawTypes)) $rawTypes = [];
    if ($clientType !== '' && !in_array($clientType, ['person', 'organization'], true)) return error('Ongeldige klantsoort.');
    if ($clientId < 0) return error('Ongeldige klant.');
    if (!in_array($assign, ['client', 'none', 'all'], true)) return error('Ongeldige toewijzing.');
    if ($assign === 'all' && ($userId === null || $userId <= 0)) return error('Kies een medewerker om alles aan toe te wijzen.');
    if ($userId !== null && $userId <= 0) $userId = null;
    if (!is_array($deadlines)) $deadlines = [];
    if ($btwRegimeMode !== null && $btwRegimeMode !== '' && !in_array($btwRegimeMode, ['client','none','month','quarter','year'], true)) {
        return error('Ongeldig BTW-regime.');
    }

    $types = array_values(array_unique(array_filter(
        $rawTypes,
        fn($t) => is_string($t) && in_array($t, VALID_PLANNING_TYPES, true)
    )));

    // Bij een expliciete btw_regime-modus worden BTW-types door het regime bepaald.
    if ($btwRegimeMode !== null && $btwRegimeMode !== '') {
        $types = array_values(array_filter($types, fn($t) => !str_starts_with($t, 'btw_')));
        if ($btwRegimeMode !== 'client') {
            $types = array_values(array_unique(array_merge($types, btwTypesForRegime($btwRegimeMode))));
        }
    }

    if ($types === [] && !($btwRegimeMode === 'client')) return error('Geen geldige types geselecteerd.');

    foreach ($deadlines as $t => $d) {
        if (!is_string($d) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) !== 1) {
            return error('Ongeldige deadline voor type ' . $t . '.');
        }
    }

    // Alleen actieve klanten: gedeactiveerde klanten krijgen geen nieuw jaarpakket.
    $sql = 'SELECT id, name, type, legal_form, relation_manager, btw_regime FROM clients WHERE is_active = 1';
    $params = [];
    if ($clientId > 0) {
        $sql .= ' AND id = ?';
        $params[] = $clientId;
    }
    if ($clientType !== '') {
        $sql .= ' AND type = ?';
        $params[] = $clientType;
    }
    $sql .= ' ORDER BY name';
    $clientStmt = $pdo->prepare($sql);
    $clientStmt->execute($params);
    $clients = $clientStmt->fetchAll();

    $existing = [];
    if ($clientId > 0) {
        // Alleen bestaande items van de betreffende klant zijn relevant.
        $existingStmt = $pdo->prepare('SELECT id, client_id, type, deadline FROM planning_items WHERE year = ? AND client_id = ?');
        $existingStmt->execute([$year, $clientId]);
    } else {
        $existingStmt = $pdo->prepare('SELECT id, client_id, type, deadline FROM planning_items WHERE year = ?');
        $existingStmt->execute([$year]);
    }
    foreach ($existingStmt->fetchAll() as $row) {
        $existing[$row['client_id'] . ':' . $row['type']] = [
            'id' => (int)$row['id'],
            'deadline' => (string)$row['deadline'],
        ];
    }

    // Medewerkers: relation_manager (bv. "Marco Steegh") matchen op de voornaam (users.name).
    $userNames = [];
    $userPatterns = [];
    $userStmt = $pdo->query('SELECT id, name FROM users');
    foreach ($userStmt->fetchAll() as $u) {
        $userNames[(int)$u['id']] = (string)$u['name'];
        $ln = strtolower(trim((string)$u['name']));
        if ($ln === '') continue;
        $userPatterns[] = ['id' => (int)$u['id'], 'pattern' => '/^' . preg_quote($ln, '/') . '(?:\s|$)/'];
    }

    $byType = [];
    $byUser = [];
    $created = 0;
    $updated = 0;
    $skipped = 0;
    $skippedNoForm = 0;
    $plannedClients = 0;
    $rows = [];
    $updateRows = [];

    foreach ($clients as $client) {
        $clientTypes = $types;
        if ($btwRegimeMode === 'client') {
            $clientRegime = (string)($client['btw_regime'] ?? 'quarter');
            $clientTypes = array_values(array_unique(array_merge($types, btwTypesForRegime($clientRegime))));
        }
        if ($clientTypes === []) continue;

        // Personen krijgen altijd alleen de standaardtype-set (bv. alleen IB);
        // voor organisaties wordt de geselecteerde set beperkt tot de rechtsvorm-types.
        if (($client['type'] ?? '') === 'person') {
            $applicable = array_values(array_intersect($clientTypes, PERSON_PLANNING_TYPES));
        } else {
            $legalForm = $client['legal_form'] ?? null;
            if ($legalForm === null || $legalForm === '') {
                $skippedNoForm++;
                continue;
            }
            $applicable = array_values(array_intersect($clientTypes, legalFormTypes((string)$legalForm)));
        }
        if ($applicable === []) continue;

        $assigned = null;
        if ($assign === 'all') {
            $assigned = $userId;
        } elseif ($assign === 'none') {
            $assigned = null;
        } else {
            $manager = strtolower(trim((string)($client['relation_manager'] ?? '')));
            if ($manager !== '') {
                foreach ($userPatterns as $cfg) {
                    if (preg_match($cfg['pattern'], $manager)) {
                        $assigned = $cfg['id'];
                        break;
                    }
                }
            }
        }
        $clientPlanned = false;
        foreach ($applicable as $type) {
            $key = $client['id'] . ':' . $type;
            // BTW-deadlines komen altijd uit de fiscale standaardregel, ook bij
            // een expliciete correctie van bestaande items.
            $deadline = str_starts_with($type, 'btw_')
                ? planningDefaultDeadline($type, $year)
                : ($deadlines[$type] ?? planningDefaultDeadline($type, $year));
            if (isset($existing[$key])) {
                if (
                    $updateBtwDeadlines &&
                    str_starts_with($type, 'btw_') &&
                    $deadline !== $existing[$key]['deadline']
                ) {
                    $updateRows[] = [$deadline, $existing[$key]['id']];
                    $updated++;
                } else {
                    $skipped++;
                }
                continue;
            }
            $rows[] = [$client['id'], $year, $type, $assigned, $deadline];
            $created++;
            $clientPlanned = true;
            $byType[$type] = ($byType[$type] ?? 0) + 1;
            $label = ($assigned !== null && isset($userNames[$assigned])) ? $userNames[$assigned] : 'Niet toegewezen';
            $byUser[$label] = ($byUser[$label] ?? 0) + 1;
        }
        if ($clientPlanned) $plannedClients++;
    }

    return [
        'year' => $year,
        'types' => $types,
        'clients' => count($clients),
        'plannedClients' => $plannedClients,
        'created' => $created,
        'updated' => $updated,
        'skipped' => $skipped,
        'skippedNoForm' => $skippedNoForm,
        'byType' => $byType,
        'byUser' => $byUser,
        'rows' => $rows,
        'updateRows' => $updateRows,
    ];
}

/** Geef een voorvertoning van het jaarpakket zonder items aan te maken. */
function batchPreviewPlanning(PDO $pdo, array $body): array {
    $plan = planBatchItems($pdo, $body);
    if (!isset($plan['rows'])) return $plan;
    return ok([
        'clients' => $plan['clients'],
        'plannedClients' => $plan['plannedClients'],
        'created' => $plan['created'],
        'updated' => $plan['updated'],
        'skipped' => $plan['skipped'],
        'skippedNoForm' => $plan['skippedNoForm'],
        'byType' => $plan['byType'],
        'byUser' => $plan['byUser'],
        'rows' => $plan['rows'],
        'updateRows' => $plan['updateRows'],
    ]);
}

/** Genereer een jaarpakket aan planningitems voor (een deel van) de klanten. */
function batchCreatePlanning(PDO $pdo, array $user, array $body): array {
    $plan = planBatchItems($pdo, $body);
    if (!isset($plan['rows'])) return $plan;

    $pdo->beginTransaction();
    $ids = [];
    try {
        $insert = $pdo->prepare("INSERT INTO planning_items (client_id, year, type, user_id, deadline, status, notes) VALUES (?, ?, ?, ?, ?, 'open', '')");
        foreach ($plan['rows'] as $row) {
            $insert->execute($row);
            $ids[] = (int)$pdo->lastInsertId();
        }
        $update = $pdo->prepare('UPDATE planning_items SET deadline = ? WHERE id = ?');
        foreach ($plan['updateRows'] as $row) {
            $update->execute($row);
            logAudit($pdo, 'update', 'planning', (int)$row[1], "Planningitem #{$row[1]} deadline hersteld naar {$row[0]}", (int)$user['id']);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        return error('Fout bij genereren: ' . $e->getMessage());
    }

    logAudit(
        $pdo,
        'create',
        'planning',
        null,
        sprintf(
            'Bulkgeneratie: %d items aangemaakt, %d deadlines bijgewerkt voor %d klanten (jaar %d, type %s, %d overgeslagen%s)',
            $plan['created'],
            $plan['updated'],
            $plan['plannedClients'],
            $plan['year'],
            implode(', ', $plan['types']),
            $plan['skipped'],
            $plan['skippedNoForm'] > 0 ? ', ' . $plan['skippedNoForm'] . ' zonder rechtsvorm' : ''
        ),
        (int)$user['id']
    );

    return ok([
        'created' => $plan['created'],
        'updated' => $plan['updated'],
        'skipped' => $plan['skipped'],
        'skippedNoForm' => $plan['skippedNoForm'],
        'clients' => $plan['clients'],
        'plannedClients' => $plan['plannedClients'],
        'byType' => $plan['byType'],
        'byUser' => $plan['byUser'],
        'ids' => $ids,
    ]);
}
