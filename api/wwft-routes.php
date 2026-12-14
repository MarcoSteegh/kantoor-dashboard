<?php
declare(strict_types=1);

/*
 * WWFT/AMLR HTTP-routes: dispatch per methode en afhandeling van de
 * acties. Wordt door api/wwft.php via handleApiRequest() aangeroepen.
 */
function wwftHandleRequest(string $method, array $query, array $body): array {
    $pdo = db();

    if ($method === 'GET') {
        requireAuth();
        $action = $query['action'] ?? 'list';

        if ($action === 'list') {
            $page = max((int)($query['page'] ?? 1), 1);
            $pageSize = min(max((int)($query['page_size'] ?? 50), 1), 200);
            $offset = ($page - 1) * $pageSize;

            $sql = "SELECT d.*, c.name AS client_name, c.legal_form AS client_legal_form,
                       c.type AS client_type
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

            // Total count for pagination metadata
            $countSql = "SELECT COUNT(*) FROM wwft_dossiers d JOIN clients c ON c.id = d.client_id";
            if ($status !== '') {
                $countSql .= " WHERE d.dossier_status = ?";
            }
            $countStmt = $pdo->prepare($countSql);
            $countStmt->execute($params);
            $total = (int)$countStmt->fetchColumn();

            $sql .= " LIMIT ? OFFSET ?";
            $params[] = $pageSize;
            $params[] = $offset;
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

            // Aantal OSR-bevindingen dat nog bevestigd moet worden. Een
            // bevinding is klaar voor bevestiging zodra de vastlegger hem
            // heeft opgeslagen (confirmed_at NULL); de uitkomst PENDING of
            // INCONCLUSIVE is een inhoudelijke conclusie, geen openstaand
            // signaal, dus die telt hier niet mee.
            $osrStmt = $pdo->prepare("
                SELECT h.dossier_id, COUNT(*) AS pending
                FROM wwft_osr_hits h
                WHERE h.confirmed_at IS NULL
                GROUP BY h.dossier_id
            ");
            $osrStmt->execute();
            $osrCounts = [];
            foreach ($osrStmt->fetchAll() as $row) {
                $osrCounts[(int)$row['dossier_id']] = (int)$row['pending'];
            }

            $dossiers = [];
            foreach ($rows as $row) {
                $item = wwftDecodeDossier($row);
                $id = (int)$row['id'];
                $item['steps_total'] = $counts[$id]['total'] ?? 8;
                $item['steps_done'] = $counts[$id]['done'] ?? 0;
                $item['osr_pending'] = $osrCounts[$id] ?? 0;
                $dossiers[] = $item;
            }
            return ok([
                'data' => $dossiers,
                'pagination' => [
                    'page' => $page,
                    'page_size' => $pageSize,
                    'total' => $total,
                    'total_pages' => (int)ceil($total / $pageSize),
                ],
            ]);
        }

        if ($action === 'detail') {
            $id = (int)($query['id'] ?? 0);
            if ($id <= 0) return error('Ongeldig ID.');
            $stmt = $pdo->prepare("
                SELECT d.*, c.name AS client_name, c.client_number, c.legal_form AS client_legal_form,
                       c.type AS client_type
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
            $dossier['workflow'] = wwftWorkflowSnapshot($pdo, $dossier);
            return ok($dossier);
        }

        if ($action === 'simplicate') {
            $clientId = (int)($query['client_id'] ?? 0);
            if ($clientId <= 0) return error('Ongeldige klant.');
            $stmt = $pdo->prepare('SELECT id, name, simplicate_id, type, legal_form, kvk_number, street, house_number, addition, postcode, city, country FROM clients WHERE id = ?');
            $stmt->execute([$clientId]);
            $client = $stmt->fetch();
            if (!$client) return error('Klant niet gevonden.');

            $nonEmpty = static fn($v) => trim((string)($v ?? '')) !== '' ? trim((string)$v) : null;
            $result = [
                'kvk_number' => $nonEmpty($client['kvk_number'] ?? null),
                'legal_form' => $nonEmpty($client['legal_form'] ?? null),
            ];
            // Entiteitsgegevens (alleen organisaties) via de gedeelde builder,
            // zodat actie en backfill dezelfde kandidaten berekenen.
            $candidates = wwftEntityPrefillCandidates($client);
            $result = array_merge($result, $candidates);

            // Entiteitsgegevens gelden alleen voor organisaties; een particulier
            // heeft geen statutaire naam of vestigingsadres.
            $isOrg = ($client['type'] ?? '') === 'organization';

            // Lokaal (via de "Sync met Simplicate") is er al voldoende: geen live call.
            // Alleen bij gaten live aanvullen en de stabiele velden terugschrijven.
            $simId = trim((string)($client['simplicate_id'] ?? ''));
            $gaps = $result['kvk_number'] === null
                || $result['legal_form'] === null
                || $result['trade_name'] === null
                || $result['entity_address_line'] === null
                || $result['entity_postal_code'] === null
                || $result['entity_city'] === null
                || $result['entity_country'] === null
                || ($result['statutory_name'] === null && $result['legal_form'] !== 'eenmanszaak');
            if (!$isOrg || $simId === '' || !$gaps) {
                return ok($result);
            }

            // Fallback: ontbrekende velden live ophalen en cachen.
            try {
                $res = Simplicate::fromEnv()->getOrganizationById($simId);
                if ($res['ok']) {
                    $org = $res['data']['data'] ?? [];
                    $kvk = normalizeSimplicateKvk($org['coc_code'] ?? null);
                    $liveForm = simplicateLegalForm($org);

                    $toUpdate = [];
                    if ($kvk !== null && $result['kvk_number'] === null) {
                        $result['kvk_number'] = $kvk;
                        $toUpdate[] = ['kvk_number = ?', $kvk];
                    }
                    if ($liveForm !== null && $result['legal_form'] === null) {
                        $result['legal_form'] = $liveForm;
                        $toUpdate[] = ['legal_form = ?', $liveForm];
                    }
                    // Alleen lege velden aanvullen met de live kandidaten.
                    $live = wwftEntityPrefillCandidates($client, $org);
                    foreach ($live as $key => $value) {
                        if ($result[$key] === null && $value !== null) $result[$key] = $value;
                    }
                    $liveAddress = $org['visiting_address'] ?? null;
                    $liveCountryCode = simplicateCountryCode($liveAddress);
                    // Handmatige waarden behouden: land alleen invullen als het
                    // nog leeg is (COALESCE), anders wint live onterecht.
                    if ($liveCountryCode !== null) $toUpdate[] = ['country = COALESCE(?, country)', $liveCountryCode];

                    if ($toUpdate !== []) {
                        $set = implode(', ', array_map(fn($c) => $c[0], $toUpdate));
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

        if ($action === 'users') {
            // De users-tabel heeft geen 'active'-kolom; zie schema.sql.
            $stmt = $pdo->query("SELECT id, name FROM users ORDER BY name");
            $users = [];
            foreach ($stmt->fetchAll() as $row) {
                $users[] = [
                    'id' => (int)$row['id'],
                    'name' => $row['name'],
                ];
            }
            return ok($users);
        }

        if ($action === 'risk_factors') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_risk_factors WHERE dossier_id = ? ORDER BY assessed_at DESC");
            $stmt->execute([$dossierId]);
            // camelCase volgens WwftRiskFactorRecord; SELECT * levert snake_case.
            return ok(array_map('wwftNormalizeRiskFactor', $stmt->fetchAll()));
        }

        if ($action === 'mandatory_measures') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_mandatory_measures WHERE dossier_id = ? ORDER BY created_at DESC");
            $stmt->execute([$dossierId]);
            $approvals = wwftSeniorApprovalMap($pdo, $dossierId);
            $measures = [];
            foreach ($stmt->fetchAll() as $row) {
                $measure = wwftNormalizeMeasure($row);
                $key = wwftMeasureApprovalKey(
                    (string)$row['measure_id'],
                    wwftMeasureRequirementsHash($row)
                );
                if (isset($approvals[$key])) {
                    $approval = $approvals[$key];
                    $measure['seniorApproval'] = [
                        'approvedBy' => (int)$approval['approved_by'],
                        'approvedAt' => $approval['approved_at'],
                        'note' => $approval['approval_note'],
                    ];
                }
                $measures[] = $measure;
            }
            return ok($measures);
        }

        if ($action === 'ubo_register_check') {
            // UBO-registercontrole (art. 4 lid 2, 10c): één record per dossier,
            // de laatste stand. checked_by komt uit de sessie, niet uit de request.
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("
                SELECT id, dossier_id, checked_at, checked_by, method, source,
                       outcome, discrepancy_details, reported_to_kvk_at,
                       kvk_reference, notes, created_at
                FROM wwft_ubo_register_checks
                WHERE dossier_id = ?
            ");
            $stmt->execute([$dossierId]);
            $row = $stmt->fetch();
            if (!$row) return ok(null);
            return ok([
                'id' => (int)$row['id'],
                'dossier_id' => (int)$row['dossier_id'],
                'checked_at' => $row['checked_at'] ?? null,
                'checked_by' => $row['checked_by'] !== null ? (int)$row['checked_by'] : null,
                'method' => $row['method'] ?? null,
                'source' => $row['source'] ?? null,
                'outcome' => $row['outcome'] ?? null,
                'discrepancy_details' => $row['discrepancy_details'] ?? null,
                'reported_to_kvk_at' => $row['reported_to_kvk_at'] ?? null,
                'kvk_reference' => $row['kvk_reference'] ?? null,
                'notes' => $row['notes'] ?? null,
                'created_at' => $row['created_at'] ?? null,
            ]);
        }

        if ($action === 'screening_findings') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_screening_findings WHERE dossier_id = ? ORDER BY screened_at DESC");
            $stmt->execute([$dossierId]);
            return ok($stmt->fetchAll());
        }

        if ($action === 'cdd_failures') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_cdd_failures WHERE dossier_id = ? ORDER BY detected_at DESC");
            $stmt->execute([$dossierId]);
            // De frontend verwacht camelCase met investigationSteps als array
            // (WwftCddFailure). SELECT * levert snake_case met een JSON-string,
            // dus normaliseren we hier in plaats van in de UI.
            $rows = [];
            foreach ($stmt->fetchAll() as $row) {
                $steps = json_decode((string)($row['investigation_steps'] ?? '[]'), true);
                $rows[] = [
                    'id' => isset($row['id']) ? (int)$row['id'] : null,
                    'failureId' => $row['failure_id'] ?? null,
                    'dossierId' => isset($row['dossier_id']) ? (int)$row['dossier_id'] : $dossierId,
                    'type' => $row['type'] ?? '',
                    'details' => $row['details'] ?? '',
                    'detectedAt' => $row['detected_at'] ?? null,
                    'detectedBy' => isset($row['detected_by']) ? (int)$row['detected_by'] : null,
                    'status' => $row['status'] ?? 'OPEN',
                    'investigationSteps' => is_array($steps) ? $steps : [],
                    'consequence' => $row['consequence'] ?? null,
                    'resolvedAt' => $row['resolved_at'] ?? null,
                    'resolvedBy' => isset($row['resolved_by']) ? (int)$row['resolved_by'] : null,
                    'resolution' => $row['resolution'] ?? null,
                ];
            }
            return ok($rows);
        }

        if ($action === 'identity_verifications') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_identity_verifications WHERE dossier_id = ? ORDER BY role, full_name, id");
            $stmt->execute([$dossierId]);
            $today = gmdate('Y-m-d');
            $rows = [];
            foreach ($stmt->fetchAll() as $row) {
                $validUntil = $row['document_valid_until'] !== null ? (string)$row['document_valid_until'] : null;
                $rows[] = [
                    'id' => isset($row['id']) ? (int)$row['id'] : null,
                    'personKey' => $row['person_key'] ?? '',
                    'dossierId' => isset($row['dossier_id']) ? (int)$row['dossier_id'] : $dossierId,
                    'role' => $row['role'] ?? '',
                    'fullName' => $row['full_name'] ?? '',
                    'addressLine' => $row['address_line'] ?? null,
                    'postalCode' => $row['postal_code'] ?? null,
                    'city' => $row['city'] ?? null,
                    'phoneFixed' => $row['phone_fixed'] ?? null,
                    'phoneMobile' => $row['phone_mobile'] ?? null,
                    'email' => $row['email'] ?? null,
                    'verificationMethod' => $row['verification_method'] ?? null,
                    'documentType' => $row['document_type'] ?? '',
                    'documentNumber' => $row['document_number'] ?? '',
                    'documentIssueDate' => $row['document_issue_date'] ?? null,
                    'documentIssuePlace' => $row['document_issue_place'] ?? null,
                    'documentValidUntil' => $validUntil,
                    // Afgeleid, niet opgeslagen: een verlopen identiteitsbewijs
                    // mag niet in de vastlegging verdwijnen zodra de datum
                    // voorbij is. De UI toont dit als openstaand punt.
                    'documentExpired' => $validUntil !== null && $validUntil < $today,
                    'birthDate' => $row['birth_date'] ?? null,
                    'birthPlace' => $row['birth_place'] ?? null,
                    'gender' => $row['gender'] ?? null,
                    'nationality' => $row['nationality'] ?? null,
                    'evidenceReference' => $row['evidence_reference'] ?? null,
                    'identificationMode' => $row['identification_mode'] ?? null,
                    'modeReason' => $row['mode_reason'] ?? null,
                    'sourceForm' => $row['source_form'] ?? '',
                    'sourceFormVersion' => $row['source_form_version'] ?? '',
                    'identifiedAt' => $row['identified_at'] ?? null,
                    'identifiedBy' => isset($row['identified_by']) ? (int)$row['identified_by'] : null,
                ];
            }
            return ok($rows);
        }

        if ($action === 'suspicions') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT *, suspicion_trigger AS `trigger` FROM wwft_suspicions WHERE dossier_id = ? ORDER BY detected_at DESC");
            $stmt->execute([$dossierId]);
            return ok($stmt->fetchAll());
        }

        if ($action === 'monitoring_signals') {
            // Actualisatie- en monitoringsignalen (art. 3 lid 10/11): wat is
            // waargenomen, wat is ermee gedaan en door wie. Nieuwste eerst.
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("
                SELECT id, dossier_id, signal_date, type, description, follow_up,
                       recorded_by, created_at
                FROM wwft_monitoring_signals
                WHERE dossier_id = ?
                ORDER BY signal_date DESC, id DESC
            ");
            $stmt->execute([$dossierId]);
            $signals = [];
            foreach ($stmt->fetchAll() as $row) {
                $signals[] = [
                    'id' => (int)$row['id'],
                    'dossier_id' => (int)$row['dossier_id'],
                    'signal_date' => $row['signal_date'] ?? null,
                    'type' => $row['type'] ?? null,
                    'description' => $row['description'] ?? null,
                    'follow_up' => $row['follow_up'] ?? null,
                    'recorded_by' => $row['recorded_by'] !== null ? (int)$row['recorded_by'] : null,
                    'created_at' => $row['created_at'] ?? null,
                ];
            }
            return ok($signals);
        }

        if ($action === 'ubo_structure') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_ubo_structure WHERE dossier_id = ?");
            $stmt->execute([$dossierId]);
            $structure = $stmt->fetch();
            if (!$structure) return ok(null);
            $structure['nodes_json'] = json_decode($structure['nodes_json'], true);
            $structure['edges_json'] = json_decode($structure['edges_json'], true);
            $structure['gaps_json'] = json_decode($structure['gaps_json'], true);
            $structure['legal_basis_json'] = json_decode($structure['legal_basis_json'], true);
            return ok($structure);
        }

        if ($action === 'open_source_research') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_open_source_research WHERE dossier_id = ?");
            $stmt->execute([$dossierId]);
            $research = $stmt->fetch();
            $hitStmt = $pdo->prepare("SELECT * FROM wwft_osr_hits WHERE dossier_id = ? ORDER BY found_at DESC, id DESC");
            $hitStmt->execute([$dossierId]);
            $hits = array_map('wwftNormalizeOsrHit', $hitStmt->fetchAll());
            $normalized = $research ? wwftNormalizeOsrResearch($research) : null;
            if ($normalized && !empty($normalized['researchLog'])) {
                // Verrijk elke logregel met de naam van de uitvoerder, zodat de
                // UI per zoekopdracht kan tonen wie hem wanneer uitvoerde. Een
                // verwijderde gebruiker levert null (de UI toont dan een
                // terugvaltekst); het id blijft bewaard voor de audit trail.
                $byIds = [];
                foreach ($normalized['researchLog'] as $logRow) {
                    if (isset($logRow['by'])) $byIds[(int)$logRow['by']] = true;
                }
                $names = [];
                if ($byIds) {
                    $placeholders = implode(',', array_fill(0, count($byIds), '?'));
                    $nameStmt = $pdo->prepare("SELECT id, name FROM users WHERE id IN ($placeholders)");
                    $nameStmt->execute(array_keys($byIds));
                    foreach ($nameStmt->fetchAll() as $userRow) {
                        $names[(int)$userRow['id']] = (string)$userRow['name'];
                    }
                }
                foreach ($normalized['researchLog'] as &$logRow) {
                    $byId = isset($logRow['by']) ? (int)$logRow['by'] : 0;
                    $logRow['byName'] = $names[$byId] ?? null;
                }
                unset($logRow);
            }
            return ok([
                'research' => $normalized,
                'hits' => $hits,
            ]);
        }

        if ($action === 'office_compliance') {
            // De grenzen van de bewaartermijn gaan mee in het antwoord, zodat de
            // UI ze niet hoeft te dupliceren. De server blijft de enige bron.
            $bounds = [
                'retentionYearsMin' => WWFT_RETENTION_YEARS_MIN,
                'retentionYearsMax' => WWFT_RETENTION_YEARS_MAX,
            ];
            $stmt = $pdo->prepare("SELECT setting_value FROM office_compliance_settings WHERE setting_key = 'compliance'");
            $stmt->execute();
            $row = $stmt->fetch();
            if (!$row) {
                return ok($bounds + [
                    'requireSecondReviewForHigh' => false,
                    'defaultReviewerId' => null,
                    'retentionYears' => WWFT_RETENTION_YEARS_DEFAULT,
                    'retentionPolicyReference' => null,
                    'dailyPolicymaker' => ['name' => null, 'position' => null, 'since' => null],
                    'complianceOfficer' => ['name' => null, 'timeAvailable' => null, 'authority' => null],
                    'auditFunction' => ['auditor' => null, 'lastReviewAt' => null, 'nextReviewAt' => null, 'reportReference' => null],
                    'whistleblowing' => ['contact' => null, 'procedureRef' => null],
                    'sanctionsScreening' => ['lastScreenedAt' => null, 'scope' => null, 'result' => null],
                ]);
            }
            $settings = json_decode($row['setting_value'], true);
            if (!is_array($settings)) $settings = [];
            $governanceOut = static function (array $settings, string $group, array $fields): array {
                $stored = $settings[$group] ?? null;
                if (!is_array($stored)) $stored = [];
                $out = [];
                foreach ($fields as $field) {
                    $value = trim((string)($stored[$field] ?? ''));
                    $out[$field] = $value === '' ? null : $value;
                }
                return $out;
            };
            return ok($bounds + [
                'requireSecondReviewForHigh' => $settings['requireSecondReviewForHigh'] ?? false,
                'defaultReviewerId' => $settings['defaultReviewerId'] ?? null,
                'retentionYears' => wwftRetentionYears($pdo),
                'retentionPolicyReference' => $settings['retentionPolicyReference'] ?? null,
                'dailyPolicymaker' => $governanceOut($settings, 'dailyPolicymaker', ['name', 'position', 'since']),
                'complianceOfficer' => $governanceOut($settings, 'complianceOfficer', ['name', 'timeAvailable', 'authority']),
                'auditFunction' => $governanceOut($settings, 'auditFunction', ['auditor', 'lastReviewAt', 'nextReviewAt', 'reportReference']),
                'whistleblowing' => $governanceOut($settings, 'whistleblowing', ['contact', 'procedureRef']),
                'sanctionsScreening' => $governanceOut($settings, 'sanctionsScreening', ['lastScreenedAt', 'scope', 'result']),
            ]);
        }

        if ($action === 'office_documents') {
            // KRA + risicobeleid (art. 2b/2c): alle versies, nieuwste eerst.
            // is_current markeert de laatste versie per type; is_overdue of de
            // reviewdatum is verstreken. Geen per-dossier blokkade: dit is een
            // kantoorsignaal, geen gate.
            $stmt = $pdo->prepare("
                SELECT id, doc_type, version, title, summary, approved_by,
                       approved_at, effective_date, review_due_date,
                       evidence_reference, created_at
                FROM wwft_office_documents
                ORDER BY doc_type, id DESC
            ");
            $stmt->execute();
            $rows = $stmt->fetchAll();
            $today = gmdate('Y-m-d');
            $seen = [];
            $documents = [];
            foreach ($rows as $row) {
                $type = (string)$row['doc_type'];
                $isCurrent = !isset($seen[$type]);
                $seen[$type] = true;
                $due = $row['review_due_date'] ?? null;
                $documents[] = [
                    'id' => (int)$row['id'],
                    'doc_type' => $type,
                    'version' => (string)$row['version'],
                    'title' => (string)$row['title'],
                    'summary' => $row['summary'] !== null ? (string)$row['summary'] : null,
                    'approved_by' => $row['approved_by'] !== null ? (int)$row['approved_by'] : null,
                    'approved_at' => $row['approved_at'] ?? null,
                    'effective_date' => $row['effective_date'] ?? null,
                    'review_due_date' => $due,
                    'evidence_reference' => $row['evidence_reference'] !== null ? (string)$row['evidence_reference'] : null,
                    'created_at' => $row['created_at'] ?? null,
                    'is_current' => $isCurrent,
                    'is_overdue' => $due !== null && $due !== '' && $due < $today,
                ];
            }
            return ok(['documents' => $documents]);
        }

        if ($action === 'staff_compliance') {
            // Opleiding/doorlichting en VOG per medewerker (fase 4). Alleen
            // beheerder. Alle gebruikers, ook zonder rij (dan alles null).
            requireAdmin();
            $stmt = $pdo->prepare("
                SELECT u.id, u.name, s.training_topic, s.training_at,
                       s.screened_at, s.screening_result, s.vog_valid_until
                FROM users u
                LEFT JOIN wwft_staff_compliance s ON s.user_id = u.id
                ORDER BY u.name
            ");
            $stmt->execute();
            $rows = [];
            foreach ($stmt->fetchAll() as $row) {
                $rows[] = [
                    'userId' => (int)$row['id'],
                    'userName' => (string)$row['name'],
                    'trainingTopic' => $row['training_topic'] !== null ? (string)$row['training_topic'] : null,
                    'trainingAt' => $row['training_at'] ?? null,
                    'screenedAt' => $row['screened_at'] ?? null,
                    'screeningResult' => $row['screening_result'] !== null ? (string)$row['screening_result'] : null,
                    'vogValidUntil' => $row['vog_valid_until'] ?? null,
                ];
            }
            return ok(['rows' => $rows]);
        }

        // F7 - bewaartermijn-overzicht. Read-only: toont per dossier of de
        // termijn is verstreken. Er wordt niets verwijderd of geanonimiseerd;
        // die beslissing hoort bij de compliancefunctionaris en volgt uit een
        // vastgesteld bewaarbeleid.
        if ($action === 'retention_overview') {
            requireAdmin();
            $years = wwftRetentionYears($pdo);
            $stmt = $pdo->prepare("
                SELECT d.id, d.dossier_status, d.risk_class, d.next_review_date,
                       d.relationship_ended_at, d.relationship_refused_at,
                       d.handler_id, c.name AS client_name
                FROM wwft_dossiers d
                JOIN clients c ON c.id = d.client_id
                ORDER BY c.name, d.id
            ");
            $stmt->execute();
            $rows = [];
            $overdue = 0;
            $eligible = 0;
            foreach ($stmt->fetchAll() as $row) {
                $status = wwftRetentionStatus($row, $years);
                if ($status['eligible']) $eligible++;
                if ($status['overdue']) $overdue++;
                $rows[] = [
                    'dossier_id' => (int)$row['id'],
                    'client_name' => (string)$row['client_name'],
                    'dossier_status' => (string)$row['dossier_status'],
                    'risk_class' => (string)$row['risk_class'],
                    'handler_id' => $row['handler_id'] !== null ? (int)$row['handler_id'] : null,
                    'next_review_date' => $status['next_review_date'],
                    'base_date' => $status['base_date'],
                    'basis' => $status['basis'],
                    'retention_until' => $status['retention_until'],
                    'eligible' => $status['eligible'],
                    'overdue' => $status['overdue'],
                    'days_remaining' => $status['days_remaining'],
                ];
            }
            // Dossiers waarvan de termijn is verstreken eerst tonen, dan die
            // binnenkort verstrijken, dan de rest.
            usort($rows, static function (array $a, array $b): int {
                if ($a['overdue'] !== $b['overdue']) return $a['overdue'] ? -1 : 1;
                $au = $a['retention_until'];
                $bu = $b['retention_until'];
                if ($au !== $bu) {
                    if ($au === null) return 1;
                    if ($bu === null) return -1;
                    return $au <=> $bu;
                }
                return 0;
            });
            return ok([
                'policy_years' => $years,
                'policy_reference' => wwftRetentionPolicyReference($pdo),
                'total' => count($rows),
                'eligible' => $eligible,
                'overdue' => $overdue,
                'dossiers' => $rows,
            ]);
        }

        if ($action === 'audit_trail') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            $limit = max(1, min((int)($query['limit'] ?? 50), 100));
            $offset = max((int)($query['offset'] ?? 0), 0);
            // Naam van de uitvoerder meeleveren (zelfde patroon als de
            // generieke audit_log): user_id 0 is een systeemactie zonder
            // ingelogde gebruiker (zoals CLI-backfills) en levert null.
            $stmt = $pdo->prepare("SELECT t.*, u.name AS user_name FROM wwft_audit_trail t LEFT JOIN users u ON u.id = t.user_id WHERE t.dossier_id = ? ORDER BY t.timestamp DESC, t.id DESC LIMIT ? OFFSET ?");
            $stmt->execute([$dossierId, $limit, $offset]);
            return ok($stmt->fetchAll());
        }

        if ($action === 'regulatory_context') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT regime, regime_effective_date, applicable_ruleset_version, transition_rule_version, applicable_articles_json, regulatory_context_json FROM wwft_dossiers WHERE id = ?");
            $stmt->execute([$dossierId]);
            $row = $stmt->fetch();
            if (!$row) return error('Dossier niet gevonden.');
            $context = [
                'regime' => $row['regime'],
                'regime_effective_date' => $row['regime_effective_date'],
                'applicable_ruleset_version' => $row['applicable_ruleset_version'],
                'transition_rule_version' => $row['transition_rule_version'],
                'applicable_articles' => json_decode($row['applicable_articles_json'] ?? '[]', true),
                'regulatory_context' => json_decode($row['regulatory_context_json'] ?? '{}', true),
            ];
            // `framework` is de afgeleide, server-zijdige classificatie. De
            // opgeslagen `regime` is de client-keuze; de server bepaalt wat
            // feitelijk van toepassing is (zelfde grensdatum als de
            // RulesetEngine in wwft-ruleset-engine.ts).
            $assessmentDate = $context['regulatory_context']['assessmentDate']
                ?? (is_string($row['regime_effective_date']) ? $row['regime_effective_date'] : null);
            $context['framework'] = wwftApplicableFramework($assessmentDate);
            return ok($context);
        }

        return error('Onbekende action.');
    }

    if ($method === 'POST') {
        $user = requireAuth();
        $action = $body['action'] ?? 'create';

        if ($action === 'senior_approval') {
            $approver = requireSeniorApprover();
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $measureId = trim((string)($body['measure_id'] ?? ''));
            $note = trim((string)($body['approval_note'] ?? ''));
            $errors = collectErrors([
                $dossierId > 0 ? null : 'Ongeldig dossier_id.',
                $measureId !== '' ? validateString($measureId, 'Maatregel', 100) : 'Maatregel is verplicht.',
                $note !== '' ? validateString($note, 'Toelichting senior-goedkeuring', 2000) : 'Een toelichting is verplicht.',
            ]);
            if ($errors) return error($errors);

            $pdo->beginTransaction();
            try {
                $measureStmt = $pdo->prepare("SELECT * FROM wwft_mandatory_measures WHERE dossier_id = ? AND measure_id = ? FOR UPDATE");
                $measureStmt->execute([$dossierId, $measureId]);
                $measure = $measureStmt->fetch();
                if (!$measure) {
                    $pdo->rollBack();
                    return error('Maatregel niet gevonden.', 404);
                }
                if (!(bool)$measure['requires_senior_approval']) {
                    $pdo->rollBack();
                    return error('Voor deze maatregel is geen senior-goedkeuring vereist.');
                }

                // Segregatie van taken: de behandelaar van het dossier mag het
                // seniorbesluit niet zelf nemen.
                $handlerStmt = $pdo->prepare("SELECT handler_id FROM wwft_dossiers WHERE id = ?");
                $handlerStmt->execute([$dossierId]);
                $dossierHandlerId = $handlerStmt->fetchColumn();
                if ($dossierHandlerId !== false && $dossierHandlerId !== null
                    && (int)$dossierHandlerId === (int)$approver['id']) {
                    $pdo->rollBack();
                    return error('De behandelaar van het dossier mag de senior-goedkeuring niet zelf afgeven.', 409);
                }

                $requirementsHash = wwftMeasureRequirementsHash($measure);
                $approvalKey = wwftMeasureApprovalKey($measureId, $requirementsHash);
                if (isset(wwftSeniorApprovalMap($pdo, $dossierId)[$approvalKey])) {
                    $pdo->rollBack();
                    return error('Deze versie van de maatregel is al goedgekeurd.');
                }

                $approvalStmt = $pdo->prepare("INSERT INTO wwft_senior_approvals (dossier_id, measure_id, requirements_hash, approved_by, approval_note) VALUES (?, ?, ?, ?, ?)");
                $approvalStmt->execute([$dossierId, $measureId, $requirementsHash, (int)$approver['id'], $note]);
                $approvalId = (int)$pdo->lastInsertId();
                $approvedAt = date('Y-m-d H:i:s');
                wwftAudit($pdo, $dossierId, 'approve', 'wwft_senior_approvals', (string)$approvalId, [
                    'old' => null,
                    'new' => [
                        'measure_id' => $measureId,
                        'requirements_hash' => $requirementsHash,
                        'approved_by' => (int)$approver['id'],
                        'approved_at' => $approvedAt,
                        'approval_note' => $note,
                    ],
                ], (int)$approver['id']);
                logAudit($pdo, 'wwft_senior_approval', 'wwft_mandatory_measure', $approvalId, "Senior-goedkeuring vastgelegd voor maatregel $measureId", (int)$approver['id']);
                $pdo->commit();
                return ok(['approvalId' => $approvalId, 'approvedAt' => $approvedAt]);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'open_source_research') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $status = (string)($body['status'] ?? 'IN_PROGRESS');
            if (!in_array($status, WWFT_OSR_STATUSES, true)) return error('Ongeldige status.');
            $nextSearchAt = null;
            if (isset($body['nextSearchAt']) && $body['nextSearchAt'] !== '') {
                $nextSearchAt = (string)$body['nextSearchAt'];
                $nextSearchAtTs = strtotime($nextSearchAt);
                if ($nextSearchAtTs === false) return error('Ongeldige nextSearchAt.');
                $nextSearchAt = date('Y-m-d', $nextSearchAtTs);
            }
            $logEntry = null;
            if (isset($body['logEntry']) && is_array($body['logEntry'])) {
                $logEntry = $body['logEntry'];
                // Resultaat van de uitgevoerde zoekopdracht (optie B): de
                // medewerker legt bij het registreren vast of er wel of geen
                // bevinding was. Oudere regels zonder uitkomst blijven geldig.
                if (array_key_exists('outcome', $logEntry) && $logEntry['outcome'] !== null && $logEntry['outcome'] !== '') {
                    if (!in_array($logEntry['outcome'], ['NO_HIT', 'HIT_PENDING'], true)) return error('Ongeldige zoekuitkomst.');
                    $logEntry['outcome'] = (string)$logEntry['outcome'];
                }
                // Zoekmachine: oudere regels zonder engine zijn Google-regels.
                if (array_key_exists('engine', $logEntry) && $logEntry['engine'] !== null && $logEntry['engine'] !== '') {
                    if (!in_array($logEntry['engine'], ['google', 'opensanctions'], true)) return error('Ongeldige zoekmachine.');
                    $logEntry['engine'] = (string)$logEntry['engine'];
                }
            }

            $pdo->beginTransaction();
            try {
                $stmt = $pdo->prepare("SELECT id FROM wwft_open_source_research WHERE dossier_id = ? FOR UPDATE");
                $stmt->execute([$dossierId]);
                $researchId = $stmt->fetchColumn();

                if ($researchId === false) {
                    $insert = $pdo->prepare("INSERT INTO wwft_open_source_research (dossier_id, status, next_search_at) VALUES (?, ?, ?)");
                    $insert->execute([$dossierId, $status, $nextSearchAt]);
                    $researchId = (int)$pdo->lastInsertId();
                } else {
                    $researchId = (int)$researchId;
                    $update = $pdo->prepare("UPDATE wwft_open_source_research SET status = ?, next_search_at = ? WHERE id = ?");
                    $update->execute([$status, $nextSearchAt, $researchId]);
                }

                $newState = ['status' => $status, 'next_search_at' => $nextSearchAt];
                if ($logEntry !== null) {
                    $current = $pdo->prepare("SELECT research_log FROM wwft_open_source_research WHERE id = ?");
                    $current->execute([$researchId]);
                    $log = json_decode((string)($current->fetchColumn() ?? '[]'), true);
                    if (!is_array($log)) $log = [];
                    $log[] = [
                        'at' => date('Y-m-d H:i:s'),
                        'by' => (int)$user['id'],
                        'entry' => $logEntry,
                    ];
                    $logUpdate = $pdo->prepare("UPDATE wwft_open_source_research SET research_log = ?, last_run_at = NOW(), last_run_by = ? WHERE id = ?");
                    $logUpdate->execute([json_encode($log), (int)$user['id'], $researchId]);
                    $newState['last_run_at'] = date('Y-m-d H:i:s');
                }

                logAudit($pdo, 'update', 'wwft_open_source_research', $researchId, "Open source research bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_open_source_research', (string)$researchId, [
                    'old' => null,
                    'new' => $newState,
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['id' => $researchId]);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'osr_hits') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $hit = $body['hit'] ?? null;
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            if (!is_array($hit)) return error('hit moet een object zijn.');

            $hitId = isset($hit['id']) ? (int)$hit['id'] : null;
            $subjectType = (string)($hit['subjectType'] ?? '');
            $category = (string)($hit['category'] ?? '');
            if (!in_array($subjectType, WWFT_OSR_SUBJECT_TYPES, true)) return error('Ongeldig subjectType.');
            if (!in_array($category, WWFT_OSR_CATEGORIES, true)) return error('Ongeldige categorie.');
            foreach (['identityMatch' => WWFT_OSR_IDENTITY_MATCH, 'sourceType' => WWFT_OSR_SOURCE_TYPES, 'sourceReliability' => WWFT_OSR_RELIABILITIES, 'wwftRelevance' => WWFT_OSR_RELEVANCE, 'riskFactorCategory' => WWFT_OSR_RISK_CATEGORIES] as $field => $allowed) {
                $value = $hit[$field] ?? '';
                if (!in_array($value, $allowed, true)) return error("Ongeldige waarde voor $field.");
            }
            $outcome = (string)($hit['outcome'] ?? 'PENDING');
            if (!in_array($outcome, WWFT_OSR_OUTCOMES, true)) return error('Ongeldige outcome.');

            $subjectLabel = mb_substr((string)($hit['subjectLabel'] ?? ''), 0, 255);
            $query = (string)($hit['query'] ?? '');
            if (mb_strlen($query) > 4000) return error('Zoekopdracht mag maximaal 4000 tekens bevatten.');
            $sourceName = mb_substr((string)($hit['sourceName'] ?? ''), 0, 255);
            $url = isset($hit['url']) && $hit['url'] !== '' ? mb_substr((string)$hit['url'], 0, 1024) : null;
            $title = isset($hit['title']) && $hit['title'] !== '' ? mb_substr((string)$hit['title'], 0, 512) : null;
            $relevanceNote = isset($hit['relevanceNote']) && $hit['relevanceNote'] !== '' ? mb_substr((string)$hit['relevanceNote'], 0, 4000) : null;
            $identityMatch = (string)($hit['identityMatch'] ?? '');
            $sourceType = (string)($hit['sourceType'] ?? '');
            $sourceReliability = (string)($hit['sourceReliability'] ?? '');
            $wwftRelevance = (string)($hit['wwftRelevance'] ?? '');
            $riskFactorCategory = (string)($hit['riskFactorCategory'] ?? '');

            $pdo->beginTransaction();
            try {
                // Zonder een vaste research-regel val er op zwemmen nooit één aan;
                // zodat een eerste bevinding zonder expliciete start kan worden
                // vastgelegd wordt de regel hier idempotent aangemaakt.
                $ensure = $pdo->prepare("INSERT INTO wwft_open_source_research (dossier_id, status) VALUES (?, 'IN_PROGRESS') ON DUPLICATE KEY UPDATE id = id");
                $ensure->execute([$dossierId]);
                $researchId = (int)$pdo->query("SELECT id FROM wwft_open_source_research WHERE dossier_id = " . (int)$dossierId)->fetchColumn();

                if ($hitId !== null && $hitId > 0) {
                    $check = $pdo->prepare("SELECT id FROM wwft_osr_hits WHERE id = ? AND dossier_id = ?");
                    $check->execute([$hitId, $dossierId]);
                    if (!$check->fetch()) {
                        $pdo->rollBack();
                        return error('Bevinding niet gevonden in dit dossier.', 404);
                    }
                    $update = $pdo->prepare("
                        UPDATE wwft_osr_hits
                        SET subject_type = ?, subject_label = ?, category = ?, query = ?,
                            source_name = ?, url = ?, title = ?,
                            identity_match = ?, source_type = ?, source_reliability = ?,
                            wwft_relevance = ?, relevance_note = ?, risk_factor_category = ?, outcome = ?
                        WHERE id = ? AND dossier_id = ?
                    ");
                    $update->execute([
                        $subjectType, $subjectLabel, $category, $query,
                        $sourceName, $url, $title,
                        $identityMatch, $sourceType, $sourceReliability,
                        $wwftRelevance, $relevanceNote, $riskFactorCategory, $outcome,
                        $hitId, $dossierId,
                    ]);
                    $entityId = $hitId;
                } else {
                    $insert = $pdo->prepare("
                        INSERT INTO wwft_osr_hits
                            (dossier_id, research_id, subject_type, subject_id, subject_label, category, query, source_name, url, title, found_by, identity_match, source_type, source_reliability, wwft_relevance, relevance_note, risk_factor_category, outcome)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ");
                    $insert->execute([
                        $dossierId,
                        $researchId,
                        $subjectType,
                        mb_substr((string)($hit['subjectId'] ?? ''), 0, 100),
                        $subjectLabel,
                        $category,
                        $query,
                        $sourceName,
                        $url,
                        $title,
                        (int)$user['id'],
                        $identityMatch,
                        $sourceType,
                        $sourceReliability,
                        $wwftRelevance,
                        $relevanceNote,
                        $riskFactorCategory,
                        $outcome,
                    ]);
                    $entityId = (int)$pdo->lastInsertId();
                }

                logAudit($pdo, 'update', 'wwft_osr_hits', $entityId, "Open source research bevinding bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_osr_hits', (string)$entityId, [
                    'old' => null,
                    'new' => $hit,
                ], (int)$user['id']);
                // Een eerdere bevestiging kan door een latere bewerking vervallen
                // (bijv. identiteitsmatch naar "niet hetzelfde"); houd de
                // afgeleide risicofactor daarom ook hier in lijn.
                wwftOsrReconcileFactors($pdo, $dossierId, (int)$user['id']);
                $pdo->commit();
                return ok(['id' => $entityId]);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'osr_review') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $hitId = (int)($body['hit_id'] ?? 0);
            $outcome = (string)($body['outcome'] ?? '');
            if ($dossierId <= 0 || $hitId <= 0) return error('Ongeldig dossier_id of hit_id.');
            if ($outcome !== 'CLEAR' && $outcome !== 'INCONCLUSIVE' && $outcome !== 'HIT') return error('Ongeldige outcome.');

            // Segregatie van taken: bevindingen worden altijd door twee personen
            // vastgelegd. Wie de bevinding heeft opgeslagen (found_by) mag de
            // eindresultaat niet zelf vastleggen; een andere bevoegde persoon wel.
            // Zo blijft de tweedeling wanneer de vastlegger even afwezig is.
            $stmt = $pdo->prepare("SELECT handler_id, reviewer_id FROM wwft_dossiers WHERE id = ?");
            $stmt->execute([$dossierId]);
            $team = $stmt->fetch();
            $reviewerId = $team && $team['reviewer_id'] !== null ? (int)$team['reviewer_id'] : null;
            $isAdminOrReviewer = $user['role'] === 'beheerder' || $reviewerId === (int)$user['id'];
            if (!$isAdminOrReviewer) return error('Alleen de reviewer van het dossier of de beheerder kan bevindingen bevestigen.', 403);

            $pdo->beginTransaction();
            try {
                $hitStmt = $pdo->prepare("SELECT * FROM wwft_osr_hits WHERE id = ? AND dossier_id = ? FOR UPDATE");
                $hitStmt->execute([$hitId, $dossierId]);
                $hitRow = $hitStmt->fetch();
                if (!$hitRow) {
                    $pdo->rollBack();
                    return error('Bevinding niet gevonden.', 404);
                }
                if ((int)$hitRow['found_by'] === (int)$user['id']) {
                    $pdo->rollBack();
                    return error('De vastlegger kan het eindresultaat van een eigen bevinding niet bevestigen; vraag een collega.', 409);
                }

                if ($outcome === 'INCONCLUSIVE') {
                    // Een onbesliste bevinding is geen vastlegging: de uitslag
                    // krijgt pas zodra hit daadwerkelijk een eindresultaat is.
                    $motivation = trim((string)($hitRow['relevance_note'] ?? ''));
                    if ($motivation === '') {
                        $pdo->rollBack();
                        return error('Een onbesliste bevinding vereist een toelichting op de bevinding.', 422);
                    }
                    $researchStmt = $pdo->prepare("SELECT next_search_at FROM wwft_open_source_research WHERE dossier_id = ?");
                    $researchStmt->execute([$dossierId]);
                    $researchRow = $researchStmt->fetch();
                    if ($researchRow === false || $researchRow['next_search_at'] === null) {
                        $pdo->rollBack();
                        return error('Een onbesliste bevinding vereist een heronderzoek-datum op het onderzoeksdossier.', 422);
                    }
                }

                $update = $pdo->prepare("UPDATE wwft_osr_hits SET outcome = ?, confirmed_by = ?, confirmed_at = NOW() WHERE id = ?");
                $update->execute([$outcome, (int)$user['id'], $hitId]);
                wwftOsrReconcileFactors($pdo, $dossierId, (int)$user['id']);

                logAudit($pdo, 'update', 'wwft_osr_hits', $hitId, "Open source research bevinding bevestigd", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'review', 'wwft_osr_hits', (string)$hitId, [
                    'old' => null,
                    'new' => ['outcome' => $outcome, 'confirmed_by' => (int)$user['id'], 'confirmed_at' => date('Y-m-d H:i:s')],
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['id' => $hitId, 'outcome' => $outcome]);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                return error($e->getMessage());
            }
        }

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

            // Geverifieerde Simplicate-prefill (Algemene gegevens): alleen voor
            // organisaties; een particulier heeft geen entiteitsgegevens. De UI
            // stuurt deze velden uitsluitend na handmatige verificatie, de
            // server bewaakt de grens en de lengtes (zelfde maxima als de PUT).
            $clientTypeStmt = $pdo->prepare('SELECT type FROM clients WHERE id = ?');
            $clientTypeStmt->execute([$clientId]);
            $isOrg = trim((string)$clientTypeStmt->fetchColumn()) === 'organization';
            $entityFields = ['statutory_name', 'trade_name', 'entity_address_line', 'entity_postal_code', 'entity_city', 'entity_country'];
            $entityValues = [
                'statutory_name' => null,
                'trade_name' => null,
                'entity_address_line' => null,
                'entity_postal_code' => null,
                'entity_city' => null,
                'entity_country' => null,
            ];
            foreach ($entityFields as $field) {
                $value = isset($body[$field]) ? trim((string)$body[$field]) : '';
                if ($value === '') {
                    $entityValues[$field] = null;
                    continue;
                }
                if (!$isOrg) return error('Entiteitsgegevens zijn alleen voor organisaties.');
                $entityValues[$field] = $value;
            }
            if ($isOrg && ($entityValues['statutory_name'] ?? null) !== null && $legalForm === 'eenmanszaak') {
                return error('Een eenmanszaak heeft geen statutaire naam.');
            }
            $entitySource = isset($body['entity_data_source']) ? trim((string)$body['entity_data_source']) : '';
            if ($entitySource !== '' && !$isOrg) return error('Entiteitsgegevens zijn alleen voor organisaties.');
            $errors = collectErrors([
                $entityValues['statutory_name'] !== null ? maxLength($entityValues['statutory_name'], 200, 'Statutaire naam') : null,
                $entityValues['trade_name'] !== null ? maxLength($entityValues['trade_name'], 200, 'Handelsnaam') : null,
                $entityValues['entity_address_line'] !== null ? maxLength($entityValues['entity_address_line'], 255, 'Vestigingsadres') : null,
                $entityValues['entity_postal_code'] !== null ? maxLength($entityValues['entity_postal_code'], 20, 'Postcode') : null,
                $entityValues['entity_city'] !== null ? maxLength($entityValues['entity_city'], 120, 'Plaats van vestiging') : null,
                $entityValues['entity_country'] !== null ? maxLength($entityValues['entity_country'], 120, 'Land van vestiging') : null,
                $entitySource !== '' ? maxLength($entitySource, 255, 'Bron van de gegevens') : null,
            ]);
            if ($errors) return error($errors);

            // Team: handler is de ingelogde gebruiker, reviewer optioneel
            $handlerId = (int)$user['id'];
            $reviewerId = null;
            if (isset($body['reviewer_id']) && $body['reviewer_id'] !== '') {
                $reviewerId = (int)$body['reviewer_id'];
                if ($reviewerId === $handlerId) {
                    return error('Reviewer mag niet dezelfde zijn als de handler.');
                }
            }

            $pdo->beginTransaction();
            try {
                $stmt = $pdo->prepare("
                    INSERT INTO wwft_dossiers (client_id, regime, regime_effective_date, applicable_ruleset_version, dossier_status, risk_class, kvk_number, legal_form, statutory_name, trade_name, entity_address_line, entity_postal_code, entity_city, entity_country, entity_data_source, created_by, handler_id, reviewer_id)
                    VALUES (?, 'WWFT', CURRENT_DATE, 'WWFT-2023', 'nieuw', 'normaal', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                $stmt->execute([
                    $clientId,
                    $kvk !== '' ? $kvk : null,
                    $legalForm !== '' ? $legalForm : null,
                    $entityValues['statutory_name'] ?? null,
                    $entityValues['trade_name'] ?? null,
                    $entityValues['entity_address_line'] ?? null,
                    $entityValues['entity_postal_code'] ?? null,
                    $entityValues['entity_city'] ?? null,
                    $entityValues['entity_country'] ?? null,
                    $entitySource !== '' ? $entitySource : null,
                    $handlerId,
                    $handlerId,
                    $reviewerId,
                ]);
                $id = (int)$pdo->lastInsertId();

                $stepStmt = $pdo->prepare("INSERT INTO wwft_steps (dossier_id, step_number) VALUES (?, ?)");
                for ($n = 1; $n <= WWFT_MAX_STEP; $n++) {
                    $stepStmt->execute([$id, $n]);
                }

                $name = wwftClientName($pdo, $clientId);
                wwftAudit($pdo, $id, 'create', 'wwft', (string)$id, [
                    'new' => ['client_id' => $clientId, 'regime' => 'WWFT', 'ruleset_version' => 'WWFT-2023'],
                ], (int)$user['id'], ['source' => 'USER']);
                logAudit($pdo, 'create', 'wwft', $id, "WWFT/AMLR-dossier aangemaakt voor $name (client $clientId)", (int)$user['id']);
                $pdo->commit();
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $e;
            }
            return ok(['id' => $id]);
        }

        if ($action === 'risk_factors') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $factors = $body['factors'] ?? [];
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            if (!is_array($factors)) return error('factors moet een lijst zijn.');
            $pdo->beginTransaction();
            try {
                $oldStmt = $pdo->prepare("SELECT * FROM wwft_risk_factors WHERE dossier_id = ? ORDER BY id");
                $oldStmt->execute([$dossierId]);
                $oldFactors = $oldStmt->fetchAll();
                $stmt = $pdo->prepare("DELETE FROM wwft_risk_factors WHERE dossier_id = ?");
                $stmt->execute([$dossierId]);
                $stmt = $pdo->prepare("
                    INSERT INTO wwft_risk_factors (dossier_id, factor_id, category, code, label, description, impact, value_json, source, assessed_at, assessed_by, legal_basis, version)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?)
                ");
                foreach ($body['factors'] as $factor) {
                    $stmt->execute([
                        $dossierId,
                        $factor['factorId'] ?? null,
                        $factor['category'] ?? '',
                        $factor['code'] ?? '',
                        $factor['label'] ?? '',
                        $factor['description'] ?? '',
                        $factor['impact'] ?? '',
                        json_encode($factor['value'] ?? null),
                        $factor['source'] ?? 'USER',
                        // assessed_by wordt niet uit de client vertrouwd: de
                        // uitvoerende gebruiker staat altijd vast.
                        (int)$user['id'],
                        $factor['legalBasis'] ?? null,
                        $factor['version'] ?? '1.0',
                    ]);
                }
                // OSR-bevindingen worden niet weggeveegd door deze replace-all:
                // bevestigde HIT's leveren hun RF_ADVERSE-factor opnieuw toe.
                wwftOsrReconcileFactors($pdo, $dossierId, (int)$user['id']);
                // Hoog-risicoland activeert canoniek een blokkerende maatregel met
                // senior-goedkeuring. Alleen toevoegen als hij er nog niet is;
                // een afgehandelde of gewijzigde maatregel blijft onaangetast.
                $savedCodes = [];
                foreach ($factors as $savedFactor) {
                    if (is_array($savedFactor)) {
                        $savedCodes[] = (string)($savedFactor['code'] ?? '');
                    }
                }
                foreach (wwftDerivedMeasuresFromFactors($savedCodes) as $derivedMeasure) {
                    $existsStmt = $pdo->prepare("
                        SELECT COUNT(*) FROM wwft_mandatory_measures
                        WHERE dossier_id = ? AND measure_id = ?
                    ");
                    $existsStmt->execute([$dossierId, $derivedMeasure['measureId']]);
                    if ((int)$existsStmt->fetchColumn() > 0) {
                        continue;
                    }
                    $measureStmt = $pdo->prepare("
                        INSERT INTO wwft_mandatory_measures
                            (dossier_id, measure_id, type, legal_basis, label, description,
                             blocks_completion, prohibits_relationship, requires_senior_approval,
                             applies_to_profiles, required_actions, completed, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING')
                    ");
                    $measureStmt->execute([
                        $dossierId,
                        $derivedMeasure['measureId'],
                        $derivedMeasure['type'],
                        $derivedMeasure['legalBasis'],
                        $derivedMeasure['label'],
                        $derivedMeasure['description'],
                        $derivedMeasure['blocksCompletion'] ? 1 : 0,
                        $derivedMeasure['prohibitsRelationship'] ? 1 : 0,
                        $derivedMeasure['requiresSeniorApproval'] ? 1 : 0,
                        json_encode($derivedMeasure['appliesToProfiles']),
                        json_encode($derivedMeasure['requiredActions']),
                    ]);
                    logAudit($pdo, 'create', 'wwft_mandatory_measures', $dossierId, "Blokkerende maatregel {$derivedMeasure['measureId']} afgeleid uit risicofactoren", (int)$user['id']);
                }
                $newStmt = $pdo->prepare("SELECT * FROM wwft_risk_factors WHERE dossier_id = ? ORDER BY id");
                $newStmt->execute([$dossierId]);
                $newFactors = $newStmt->fetchAll();
                logAudit($pdo, 'update', 'wwft_risk_factors', $dossierId, "Risicofactoren bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_risk_factors', "dossier:$dossierId", [
                    'old' => $oldFactors,
                    'new' => $newFactors,
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['count' => count($body['factors'])]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'mandatory_measures') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $measures = $body['measures'] ?? [];
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            if (!is_array($measures)) return error('measures moet een lijst zijn.');

            $pdo->beginTransaction();
            try {
                $oldStmt = $pdo->prepare("SELECT * FROM wwft_mandatory_measures WHERE dossier_id = ? ORDER BY id");
                $oldStmt->execute([$dossierId]);
                $oldMeasures = $oldStmt->fetchAll();
                $storedMeasuresById = [];
                foreach ($oldMeasures as $storedMeasure) {
                    $storedMeasuresById[(string)$storedMeasure['measure_id']] = wwftNormalizeMeasure($storedMeasure);
                }
                $progressKeys = array_flip(['completed', 'status', 'completedAt', 'completedBy', 'evidenceDocId']);
                foreach (wwftRequiredSeniorMeasures($pdo, $dossierId) as $measureId => $requiredMeasure) {
                    $providedIndex = null;
                    foreach ($measures as $index => $measure) {
                        if (is_array($measure) && ($measure['measureId'] ?? '') === $measureId) {
                            $providedIndex = $index;
                            break;
                        }
                    }
                    $storedProgress = array_intersect_key($storedMeasuresById[$measureId] ?? [], $progressKeys);
                    if ($providedIndex === null) {
                        $measures[] = array_merge($requiredMeasure, $storedProgress);
                    } else {
                        $requestedProgress = array_intersect_key($measures[$providedIndex], $progressKeys);
                        $measures[$providedIndex] = array_merge($requiredMeasure, $storedProgress, $requestedProgress);
                    }
                }
                $stmt = $pdo->prepare("DELETE FROM wwft_mandatory_measures WHERE dossier_id = ?");
                $stmt->execute([$dossierId]);
                $stmt = $pdo->prepare("
                    INSERT INTO wwft_mandatory_measures (dossier_id, measure_id, type, legal_basis, label, description, blocks_completion, prohibits_relationship, requires_senior_approval, applies_to_profiles, required_actions, completed, status, completed_at, completed_by, evidence_doc_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                // Booleanvelden expliciet naar 0/1 casten: PDO stuurt een PHP-false
                // anders als lege string, en MySQL 8 (STRICT_TRANS_TABLES, de
                // standaard) weigert '' in een NOT NULL tinyint-kolom met
                // "Incorrect integer value". MariaDB op XAMPP accepteert dat
                // stilzwijgend, waardoor dit alleen in CI misging.
                foreach ($measures as $measure) {
                    // completed_by is een actorveld: de client mag het niet
                    // bepalen. Bij een reeds afgeronde maatregel blijft de
                    // oorspronkelijke afronder staan; pas bij een nieuwe
                    // afronding wordt de ingelogde gebruiker vastgelegd.
                    $storedCompletedBy = $storedMeasuresById[(string)($measure['measureId'] ?? '')]['completedBy'] ?? null;
                    $completedBy = !empty($measure['completed'])
                        ? (int)($storedCompletedBy ?? $user['id'])
                        : null;
                    $stmt->execute([
                        $dossierId,
                        $measure['measureId'] ?? null,
                        $measure['type'] ?? '',
                        $measure['legalBasis'] ?? '',
                        $measure['label'] ?? '',
                        $measure['description'] ?? '',
                        !empty($measure['blocksCompletion']) ? 1 : 0,
                        !empty($measure['prohibitsRelationship']) ? 1 : 0,
                        !empty($measure['requiresSeniorApproval']) ? 1 : 0,
                        json_encode($measure['appliesToProfiles'] ?? []),
                        json_encode($measure['requiredActions'] ?? []),
                        !empty($measure['completed']) ? 1 : 0,
                        $measure['status'] ?? 'PENDING',
                        wwftNormalizeDateTime($measure['completedAt'] ?? null),
                        $completedBy,
                        $measure['evidenceDocId'] ?? null,
                    ]);
                }
                $newStmt = $pdo->prepare("SELECT * FROM wwft_mandatory_measures WHERE dossier_id = ? ORDER BY id");
                $newStmt->execute([$dossierId]);
                $newMeasures = $newStmt->fetchAll();
                logAudit($pdo, 'update', 'wwft_mandatory_measures', $dossierId, "Verplichte maatregelen bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_mandatory_measures', "dossier:$dossierId", [
                    'old' => $oldMeasures,
                    'new' => $newMeasures,
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['count' => count($measures)]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'screening_findings') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $findings = $body['findings'] ?? [];
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            if (!is_array($findings)) return error('findings moet een lijst zijn.');
            $pdo->beginTransaction();
            try {
                $oldFindingStmt = $pdo->prepare("SELECT * FROM wwft_screening_findings WHERE dossier_id = ? ORDER BY id");
                $oldFindingStmt->execute([$dossierId]);
                $oldFindings = $oldFindingStmt->fetchAll();
                // Actorvelden zijn niet client-gedreven. Voor bestaande
                // bevindingen behouden we de oorspronkelijke screener/reviewer;
                // alleen nieuwe bevindingen krijgen de ingelogde gebruiker.
                $storedFindingActors = [];
                foreach ($oldFindings as $oldFinding) {
                    $storedFindingActors[(string)$oldFinding['finding_id']] = [
                        'screenedBy' => $oldFinding['screened_by'],
                        'reviewedBy' => $oldFinding['reviewed_by'] !== null ? (int)$oldFinding['reviewed_by'] : null,
                    ];
                }
                $oldMeasureStmt = $pdo->prepare("SELECT * FROM wwft_mandatory_measures WHERE dossier_id = ? ORDER BY id");
                $oldMeasureStmt->execute([$dossierId]);
                $oldMeasures = $oldMeasureStmt->fetchAll();
                $stmt = $pdo->prepare("DELETE FROM wwft_screening_findings WHERE dossier_id = ?");
                $stmt->execute([$dossierId]);
                $stmt = $pdo->prepare("
                    INSERT INTO wwft_screening_findings (dossier_id, finding_id, type, screened_at, screened_by, status, details, source, reference_id, reviewed_at, reviewed_by, resolution, linked_mandatory_measures, regulatory_source, legal_basis)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                foreach ($body['findings'] as $finding) {
                    // screened_by/reviewed_by zijn actorvelden en nooit
                    // client-gedreven; zie $storedFindingActors.
                    $findingKey = (string)($finding['findingId'] ?? '');
                    $storedActors = $storedFindingActors[$findingKey] ?? null;
                    $screenedBy = $storedActors['screenedBy'] ?? (string)$user['id'];
                    $reviewedAt = wwftNormalizeDateTime($finding['reviewedAt'] ?? null);
                    $reviewedBy = $reviewedAt === null
                        ? null
                        : (int)($storedActors['reviewedBy'] ?? $user['id']);
                    $stmt->execute([
                        $dossierId,
                        $finding['findingId'] ?? null,
                        $finding['type'] ?? '',
                        wwftNormalizeDateTime($finding['screenedAt'] ?? null),
                        $screenedBy,
                        $finding['status'] ?? '',
                        $finding['details'] ?? '',
                        $finding['source'] ?? '',
                        $finding['referenceId'] ?? null,
                        $reviewedAt,
                        $reviewedBy,
                        $finding['resolution'] ?? null,
                        json_encode($finding['linkedMandatoryMeasures'] ?? []),
                        $finding['regulatorySource'] ?? 'INTERNAL_POLICY',
                        $finding['legalBasis'] ?? null,
                    ]);
                }

                // De server leidt de verplichte maatregelen zelf af uit de
                // bevindingen; anders zou de UI een tweede regelmotor moeten
                // bijhouden. Bestaande maatregelen worden niet overschreven:
                // een maatregel die al is afgerond of afgekeurd blijft staan.
                $derived = [];
                foreach ($body['findings'] as $finding) {
                    foreach (wwftDerivedMeasures($finding) as $measure) {
                        $derived[$measure['measureId']] = $measure;
                    }
                }
                foreach ($derived as $measureId => $measure) {
                    $exists = $pdo->prepare("SELECT id FROM wwft_mandatory_measures WHERE dossier_id = ? AND measure_id = ?");
                    $exists->execute([$dossierId, $measureId]);
                    if ($exists->fetch()) {
                        continue;
                    }
                    $m = $pdo->prepare("
                        INSERT INTO wwft_mandatory_measures
                            (dossier_id, measure_id, type, legal_basis, label, description,
                             blocks_completion, prohibits_relationship, requires_senior_approval,
                             applies_to_profiles, required_actions, completed, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ");
                    $m->execute([
                        $dossierId,
                        $measureId,
                        $measure['type'],
                        $measure['legalBasis'],
                        $measure['label'],
                        $measure['description'],
                        $measure['blocksCompletion'] ? 1 : 0,
                        $measure['prohibitsRelationship'] ? 1 : 0,
                        $measure['requiresSeniorApproval'] ? 1 : 0,
                        json_encode($measure['appliesToProfiles']),
                        json_encode($measure['requiredActions']),
                        0,
                        $measure['status'],
                    ]);
                }

                $newFindingStmt = $pdo->prepare("SELECT * FROM wwft_screening_findings WHERE dossier_id = ? ORDER BY id");
                $newFindingStmt->execute([$dossierId]);
                $newFindings = $newFindingStmt->fetchAll();
                $newMeasureStmt = $pdo->prepare("SELECT * FROM wwft_mandatory_measures WHERE dossier_id = ? ORDER BY id");
                $newMeasureStmt->execute([$dossierId]);
                $newMeasures = $newMeasureStmt->fetchAll();
                logAudit($pdo, 'update', 'wwft_screening_findings', $dossierId, "Screening-bevindingen bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_screening_findings', "dossier:$dossierId", [
                    'old' => ['findings' => $oldFindings, 'mandatory_measures' => $oldMeasures],
                    'new' => ['findings' => $newFindings, 'mandatory_measures' => $newMeasures],
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['count' => count($body['findings'])]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'cdd_failures') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $failures = $body['failures'] ?? [];
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            if (!is_array($failures)) return error('failures moet een lijst zijn.');
            // Canonical validatie: alle CDD failure types worden gevalideerd via validateCddFailure()
            foreach ($body['failures'] as $failure) {
                $violations = validateCddFailure($failure);
                if (!empty($violations)) {
                    return error(implode('; ', $violations));
                }
            }
            $pdo->beginTransaction();
            try {
                $oldStmt = $pdo->prepare("SELECT * FROM wwft_cdd_failures WHERE dossier_id = ? ORDER BY id");
                $oldStmt->execute([$dossierId]);
                $oldFailures = $oldStmt->fetchAll();
                // Actorvelden (detected_by/resolved_by) zijn niet client-
                // gedreven. Bestaande failures behouden hun oorspronkelijke
                // actor; alleen nieuwe registraties krijgen de ingelogde
                // gebruiker.
                $storedFailureActors = [];
                foreach ($oldFailures as $oldFailure) {
                    $storedFailureActors[(string)$oldFailure['failure_id']] = [
                        'detectedBy' => (int)$oldFailure['detected_by'],
                        'resolvedBy' => $oldFailure['resolved_by'] !== null ? (int)$oldFailure['resolved_by'] : null,
                    ];
                }
                $stmt = $pdo->prepare("DELETE FROM wwft_cdd_failures WHERE dossier_id = ?");
                $stmt->execute([$dossierId]);
                $stmt = $pdo->prepare("
                    INSERT INTO wwft_cdd_failures (dossier_id, failure_id, type, details, detected_at, detected_by, status, investigation_steps, consequence, resolved_at, resolved_by, resolution)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                foreach ($body['failures'] as $failure) {
                    // detected_at is een feitelijk gegeven. detected_by en
                    // resolved_by zijn actorvelden en worden nooit uit de
                    // client vertrouwd; zie $storedFailureActors.
                    $detectedAt = wwftNormalizeDateTime($failure['detectedAt'] ?? null) ?? date('Y-m-d H:i:s');
                    $storedActors = $storedFailureActors[(string)($failure['failureId'] ?? '')] ?? null;
                    $detectedBy = (int)($storedActors['detectedBy'] ?? $user['id']);
                    $resolvedAt = wwftNormalizeDateTime($failure['resolvedAt'] ?? null);
                    $resolvedBy = $resolvedAt === null
                        ? null
                        : (int)($storedActors['resolvedBy'] ?? $user['id']);
                    $stmt->execute([
                        $dossierId,
                        $failure['failureId'] ?? null,
                        $failure['type'] ?? '',
                        $failure['details'] ?? '',
                        $detectedAt,
                        $detectedBy,
                        $failure['status'] ?? 'OPEN',
                        json_encode($failure['investigationSteps'] ?? []),
                        $failure['consequence'] ?? 'REQUEST_ADDITIONAL_INFO',
                        $resolvedAt,
                        $resolvedBy,
                        $failure['resolution'] ?? null,
                    ]);
                }
                $newStmt = $pdo->prepare("SELECT * FROM wwft_cdd_failures WHERE dossier_id = ? ORDER BY id");
                $newStmt->execute([$dossierId]);
                $newFailures = $newStmt->fetchAll();
                logAudit($pdo, 'update', 'wwft_cdd_failures', $dossierId, "CDD-faalfouten bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_cdd_failures', "dossier:$dossierId", [
                    'old' => $oldFailures,
                    'new' => $newFailures,
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['count' => count($body['failures'])]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'identity_verifications') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $persons = $body['persons'] ?? [];
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            if (!is_array($persons)) return error('persons moet een lijst zijn.');

            // Canonical validatie: de hele lijst wordt vóór enige
            // databasebewerking gecontroleerd, zodat een halve lijst wordt
            // opgeslagen.
            foreach ($persons as $person) {
                $violations = validateIdentityVerification($person);
                if (!empty($violations)) {
                    return error(implode('; ', $violations));
                }
            }

            // Identificatie op afstand (fase 3.2, P2-2) mag alleen bij
            // risicoklasse laag of normaal. De overige wijzen kennen geen
            // risicokoppeling; een lege wijze (niet vastgelegd) mag altijd.
            $riskStmt = $pdo->prepare('SELECT risk_class FROM wwft_dossiers WHERE id = ?');
            $riskStmt->execute([$dossierId]);
            $riskClass = trim((string)$riskStmt->fetchColumn());
            foreach ($persons as $person) {
                if (($person['identificationMode'] ?? null) === 'remote'
                    && $riskClass !== 'laag' && $riskClass !== 'normaal') {
                    return error('Identificatie op afstand is alleen toegestaan bij risicoklasse laag of normaal.');
                }
            }

            $pdo->beginTransaction();
            try {
                $oldStmt = $pdo->prepare("SELECT * FROM wwft_identity_verifications WHERE dossier_id = ? ORDER BY id");
                $oldStmt->execute([$dossierId]);
                $oldPersons = $oldStmt->fetchAll();

                // identified_by is een actorveld en komt nooit uit de client.
                // Een bestaande registratie houdt degene die geïdentificeerd
                // heeft; alleen een nieuwe registratie krijgt de ingelogde
                // gebruiker. Daarom stuurt de client de person_key van een
                // bestaande registratie ongewijzigd terug: zonder die sleutel
                // kan de server niet onderscheiden of een persoon wordt
                // bijgewerkt of nieuw is.
                $storedActors = [];
                $usedKeys = [];
                foreach ($oldPersons as $oldPerson) {
                    $storedActors[(string)$oldPerson['person_key']] = (int)$oldPerson['identified_by'];
                    $usedKeys[] = (string)$oldPerson['person_key'];
                }
                $keySeq = 0;
                $nextKey = static function () use (&$keySeq, $usedKeys): string {
                    do {
                        $keySeq++;
                        $key = 'PERSON-' . $keySeq;
                    } while (in_array($key, $usedKeys, true));
                    $usedKeys[] = $key;
                    return $key;
                };

                $stmt = $pdo->prepare("DELETE FROM wwft_identity_verifications WHERE dossier_id = ?");
                $stmt->execute([$dossierId]);
                $stmt = $pdo->prepare("
                    INSERT INTO wwft_identity_verifications
                        (dossier_id, person_key, role, full_name, address_line, postal_code, city,
                         phone_fixed, phone_mobile, email, verification_method, document_type,
                         document_number, document_issue_date, document_issue_place, document_valid_until,
                         birth_date, birth_place, gender, nationality, evidence_reference,
                         identification_mode, mode_reason,
                         source_form, source_form_version, identified_at, identified_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                $keys = [];
                foreach ($persons as $person) {
                    $providedKey = trim((string)($person['personKey'] ?? ''));
                    if ($providedKey !== '' && isset($storedActors[$providedKey])) {
                        $key = $providedKey;
                        $identifiedBy = $storedActors[$providedKey];
                    } else {
                        $key = $nextKey();
                        $identifiedBy = (int)$user['id'];
                    }
                    $keys[] = $key;
                    $identifiedAt = wwftNormalizeDate($person['identifiedAt'] ?? null) ?? gmdate('Y-m-d');
                    // Lege wijze betekent niet vastgelegd; een lege string past
                    // niet in de ENUM-kolom en wordt daarom null.
                    $identificationMode = $person['identificationMode'] ?? null;
                    if ($identificationMode === '') $identificationMode = null;
                    $stmt->execute([
                        $dossierId,
                        $key,
                        $person['role'] ?? '',
                        trim((string)($person['fullName'] ?? '')),
                        wwftNullIfBlank($person['addressLine'] ?? null),
                        wwftNullIfBlank($person['postalCode'] ?? null),
                        wwftNullIfBlank($person['city'] ?? null),
                        wwftNullIfBlank($person['phoneFixed'] ?? null),
                        wwftNullIfBlank($person['phoneMobile'] ?? null),
                        wwftNullIfBlank($person['email'] ?? null),
                        wwftNullIfBlank($person['verificationMethod'] ?? null),
                        $person['documentType'] ?? '',
                        trim((string)($person['documentNumber'] ?? '')),
                        wwftNormalizeDate($person['documentIssueDate'] ?? null),
                        wwftNullIfBlank($person['documentIssuePlace'] ?? null),
                        wwftNormalizeDate($person['documentValidUntil'] ?? null),
                        wwftNormalizeDate($person['birthDate'] ?? null),
                        wwftNullIfBlank($person['birthPlace'] ?? null),
                        wwftNullIfBlank($person['gender'] ?? null),
                        wwftNullIfBlank($person['nationality'] ?? null),
                        wwftNullIfBlank($person['evidenceReference'] ?? null),
                        // Wijze van identificatie (fase 3.2): leeg betekent niet
                        // vastgelegd; de enum is vooraf gevalideerd.
                        $identificationMode,
                        wwftNullIfBlank($person['modeReason'] ?? null),
                        // Het bronformulier is server-canoniek: het is dezelfde
                        // vastlegging voor iedere registratie, dus de client
                        // mag hier geen versie bij verzinnen.
                        WWFT_IDENTITY_SOURCE_FORM,
                        WWFT_IDENTITY_SOURCE_FORM_VERSION,
                        $identifiedAt,
                        $identifiedBy,
                    ]);
                }
                $newStmt = $pdo->prepare("SELECT * FROM wwft_identity_verifications WHERE dossier_id = ? ORDER BY id");
                $newStmt->execute([$dossierId]);
                $newPersons = $newStmt->fetchAll();
                logAudit($pdo, 'update', 'wwft_identity_verifications', $dossierId, "Identificatie en verificatie bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_identity_verifications', "dossier:$dossierId", [
                    'old' => $oldPersons,
                    'new' => $newPersons,
                ], (int)$user['id']);
                if (wwftIdentitySignature($oldPersons) !== wwftIdentitySignature($newPersons)) {
                    wwftTriggerOsrRecheck($pdo, $dossierId, (int)$user['id'], 'de identificatiegegevens van het dossier zijn gewijzigd');
                }
                $pdo->commit();
                return ok(['count' => count($persons), 'personKeys' => $keys]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'suspicions') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            $suspicions = $body['suspicions'] ?? [];
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            if (!is_array($suspicions)) return error('suspicions moet een lijst zijn.');

            // F2 - invoervalidatie vooraf, vóór enige databasebewerking.
            // Zonder deze controles werd een typefout in type/status stilzwijgend
            // opgeslagen (en later onherkenbaar getoond), gaf een ontbrekende
            // suspicionId een SQL-fout in plaats van een leesbare melding, en
            // faalde één ongeldig item de hele lijst zonder te noemen welk item de
            // oorzaak was. De inhoud mag leeg blijven: een melding kan uit pure
            // metadata plus STR-referentie bestaan.
            $validatedSuspicious = [];
            $seenSuspicionIds = [];
            foreach ($suspicions as $index => $suspicion) {
                $label = 'Verdenking #' . ($index + 1);
                if (!is_array($suspicion)) return error("$label is geen object.");

                $err = validateString($suspicion['suspicionId'] ?? null, "$label suspicionId", 100);
                if ($err !== null) return error($err);
                $suspicionId = trim((string)$suspicion['suspicionId']);
                if (isset($seenSuspicionIds[$suspicionId])) {
                    return error("$label herhaalt suspicionId '$suspicionId'.");
                }
                $seenSuspicionIds[$suspicionId] = true;

                $type = $suspicion['type'] ?? null;
                $err = validateInArray($type, VALID_WWFT_SUSPICION_TYPES, "$label type");
                if ($err !== null) return error($err);

                $status = $suspicion['status'] ?? 'REPORTED';
                $err = validateInArray($status, VALID_WWFT_SUSPICION_STATUSES, "$label status");
                if ($err !== null) return error($err);

                $legalBasis = $suspicion['legalBasis'] ?? 'AMLR Art. 69';
                $err = validateInArray($legalBasis, VALID_WWFT_SUSPICION_LEGAL_BASES, "$label legalBasis");
                if ($err !== null) return error($err);

                // Aanleiding van de melding: niet alleen een ongebruikelijke
                // transactie, maar ook een mislukt cliëntenonderzoek of een
                // beëindigde relatie (subjectieve indicator).
                $trigger = $suspicion['trigger'] ?? 'unusual_transaction';
                $err = validateInArray($trigger, VALID_WWFT_SUSPICION_TRIGGERS, "$label trigger");
                if ($err !== null) return error($err);

                $linkedFailureId = trim((string)($suspicion['linkedFailureId'] ?? ''));
                if ($linkedFailureId !== '') {
                    $err = validateString($linkedFailureId, "$label linkedFailureId", 120);
                    if ($err !== null) return error($err);
                } else {
                    $linkedFailureId = null;
                }
                $linkedFindingId = trim((string)($suspicion['linkedFindingId'] ?? ''));
                if ($linkedFindingId !== '') {
                    $err = validateString($linkedFindingId, "$label linkedFindingId", 120);
                    if ($err !== null) return error($err);
                } else {
                    $linkedFindingId = null;
                }

                $description = $suspicion['description'] ?? '';
                if (!is_string($description)) return error("$label description moet tekst zijn.");
                $description = trim($description);
                $err = validateString($description, "$label description", WWFT_MAX_SUSPICION_DESCRIPTION, false);
                if ($err !== null) return error($err);

                $strReference = $suspicion['strReference'] ?? null;
                if ($strReference !== null && $strReference !== '') {
                    $err = validateString($strReference, "$label strReference", WWFT_MAX_SUSPICION_REFERENCE);
                    if ($err !== null) return error($err);
                }

                $validatedSuspicious[] = [
                    'suspicionId' => $suspicionId,
                    'type' => $type,
                    'trigger' => $trigger,
                    'linkedFailureId' => $linkedFailureId,
                    'linkedFindingId' => $linkedFindingId,
                    'description' => $description,
                    'status' => $status,
                    'legalBasis' => $legalBasis,
                    'detectedAt' => $suspicion['detectedAt'] ?? null,
                    'strReportedAt' => $suspicion['strReportedAt'] ?? null,
                    'strReference' => $strReference !== null && $strReference !== '' ? trim((string)$strReference) : null,
                ];
            }

            $pdo->beginTransaction();
            try {
                $suspicionSnapshotColumns = 'id, suspicion_id, type, suspicion_trigger, linked_failure_id, linked_finding_id, detected_at, detected_by, status, str_reported_at, str_reference, legal_basis';
                $oldStmt = $pdo->prepare("SELECT $suspicionSnapshotColumns FROM wwft_suspicions WHERE dossier_id = ? ORDER BY id");
                $oldStmt->execute([$dossierId]);
                $oldSuspicions = $oldStmt->fetchAll();
                // detected_by is een actorveld: bestaande meldingen behouden
                // hun oorspronkelijke detector, nieuwe krijgen de ingelogde
                // gebruiker. De client kan hier niets aan veranderen.
                $storedSuspicionDetectors = [];
                foreach ($oldSuspicions as $oldSuspicion) {
                    $storedSuspicionDetectors[(string)$oldSuspicion['suspicion_id']] = (int)$oldSuspicion['detected_by'];
                }
                $stmt = $pdo->prepare("DELETE FROM wwft_suspicions WHERE dossier_id = ?");
                $stmt->execute([$dossierId]);
                $stmt = $pdo->prepare("
                    INSERT INTO wwft_suspicions (dossier_id, suspicion_id, type, suspicion_trigger, linked_failure_id, linked_finding_id, description, detected_at, detected_by, status, str_reported_at, str_reference, legal_basis)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                foreach ($validatedSuspicious as $suspicion) {
                    // detected_at is feitelijk; detected_by is een actorveld en
                    // wordt nooit uit de client vertrouwd; zie
                    // $storedSuspicionDetectors.
                    $detectedAt = wwftNormalizeDateTime($suspicion['detectedAt']) ?? date('Y-m-d H:i:s');
                    $detectedBy = (int)($storedSuspicionDetectors[$suspicion['suspicionId']] ?? $user['id']);
                    $stmt->execute([
                        $dossierId,
                        $suspicion['suspicionId'],
                        $suspicion['type'],
                        $suspicion['trigger'],
                        $suspicion['linkedFailureId'],
                        $suspicion['linkedFindingId'],
                        $suspicion['description'],
                        $detectedAt,
                        $detectedBy,
                        $suspicion['status'],
                        wwftNormalizeDateTime($suspicion['strReportedAt']),
                        $suspicion['strReference'],
                        $suspicion['legalBasis'],
                    ]);
                }
                $newStmt = $pdo->prepare("SELECT $suspicionSnapshotColumns FROM wwft_suspicions WHERE dossier_id = ? ORDER BY id");
                $newStmt->execute([$dossierId]);
                $newSuspicions = $newStmt->fetchAll();
                logAudit($pdo, 'update', 'wwft_suspicions', $dossierId, "Verdachtes bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_suspicions', "dossier:$dossierId", [
                    'old' => $oldSuspicions,
                    'new' => $newSuspicions,
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['count' => count($body['suspicions'])]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'ubo_structure') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $nodes = $body['nodes'] ?? [];
            $edges = $body['edges'] ?? [];
            if (!is_array($nodes) || !is_array($edges)) return error('nodes en edges moeten lijsten zijn.');
            // Valideer determinationStatus tegen canonical waarden (UboDeterminationStatus)
            $allowedDeterminationStatus = ['NOT_INVESTIGATED', 'INFORMATION_MISSING', 'CONFLICTING_INFORMATION', 'IDENTIFIED', 'CANNOT_BE_ESTABLISHED', 'SENIOR_OFFICIAL_DESIGNATED'];
            $assessment = $body['assessment'] ?? [];
            $determinationStatus = $assessment['determinationStatus'] ?? 'NOT_INVESTIGATED';
            if (!in_array($determinationStatus, $allowedDeterminationStatus, true)) {
                return error('Ongeldige determinationStatus: ' . $determinationStatus);
            }
            if (wwftDossierIsSoleProprietorship($pdo, $dossierId)) {
                $hasSubmittedClaims = count($nodes) > 0
                    || count($edges) > 0
                    || !empty($assessment['uboIdentified'])
                    || !empty($assessment['gaps'])
                    || $determinationStatus !== 'NOT_INVESTIGATED';
                if ($hasSubmittedClaims) {
                    return error('Een eenmanszaak kan geen UBO-structuur hebben. Leg eerst expliciet een lege structuur vast.', 409);
                }
            }
            $pdo->beginTransaction();
            try {
                $oldStructureStmt = $pdo->prepare("SELECT * FROM wwft_ubo_structure WHERE dossier_id = ?");
                $oldStructureStmt->execute([$dossierId]);
                $oldStructureRow = $oldStructureStmt->fetch();
                $oldStructure = $oldStructureRow ? [
                    'client_id' => (int)$oldStructureRow['client_id'],
                    'nodes' => json_decode((string)$oldStructureRow['nodes_json'], true) ?? [],
                    'edges' => json_decode((string)$oldStructureRow['edges_json'], true) ?? [],
                    'rootNodeId' => $oldStructureRow['root_node_id'],
                    'assessment' => [
                        'uboIdentified' => (bool)$oldStructureRow['ubo_identified'],
                        'gaps' => json_decode((string)$oldStructureRow['gaps_json'], true) ?? [],
                        'complexStructure' => (bool)$oldStructureRow['complex_structure'],
                        'determinationStatus' => $oldStructureRow['determination_status'],
                        'legalBasis' => json_decode((string)$oldStructureRow['legal_basis_json'], true) ?? [],
                        'lastAssessedAt' => $oldStructureRow['last_assessed_at'],
                        'assessedBy' => (int)$oldStructureRow['assessed_by'],
                    ],
                ] : null;
                $existingId = null;
                $stmt = $pdo->prepare("SELECT id FROM wwft_ubo_structure WHERE dossier_id = ?");
                $stmt->execute([$dossierId]);
                $existingId = $stmt->fetchColumn();

                $stmt = $pdo->prepare("DELETE FROM wwft_ubo_nodes WHERE structure_id = ?");
                $stmt->execute([$existingId ? (int)$existingId : 0]);
                $stmt = $pdo->prepare("DELETE FROM wwft_ubo_edges WHERE structure_id = ?");
                $stmt->execute([$existingId ? (int)$existingId : 0]);

                $stmt = $pdo->prepare("
                    INSERT INTO wwft_ubo_structure (dossier_id, client_id, nodes_json, edges_json, root_node_id, ubo_identified, gaps_json, complex_structure, determination_status, legal_basis_json, last_assessed_at, assessed_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
                    ON DUPLICATE KEY UPDATE nodes_json=VALUES(nodes_json), edges_json=VALUES(edges_json), root_node_id=VALUES(root_node_id), ubo_identified=VALUES(ubo_identified), gaps_json=VALUES(gaps_json), complex_structure=VALUES(complex_structure), determination_status=VALUES(determination_status), legal_basis_json=VALUES(legal_basis_json), last_assessed_at=VALUES(last_assessed_at), assessed_by=VALUES(assessed_by)
                ");
                $assessment = $body['assessment'] ?? [];
                $stmt->execute([
                    $dossierId,
                    $body['client_id'] ?? 0,
                    json_encode($nodes),
                    json_encode($edges),
                    $body['rootNodeId'] ?? '',
                    (bool)($assessment['uboIdentified'] ?? false) ? 1 : 0,
                    json_encode($assessment['gaps'] ?? []),
                    (bool)($assessment['complexStructure'] ?? false) ? 1 : 0,
                    $assessment['determinationStatus'] ?? 'NOT_INVESTIGATED',
                    json_encode($assessment['legalBasis'] ?? []),
                    (int)$user['id'],
                ]);
                $structureId = (int)$pdo->lastInsertId();

                $nodeStmt = $pdo->prepare("INSERT INTO wwft_ubo_nodes (structure_id, node_id, type, name, identifiers_json, address_json, nationality, fin, date_of_birth, is_ubo, ownership_pct, control_pct, control_type, data_quality, legal_basis) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                foreach ($nodes as $node) {
                    $nodeStmt->execute([
                        $structureId,
                        $node['id'] ?? '',
                        $node['type'] ?? '',
                        $node['name'] ?? '',
                        json_encode($node['identifiers'] ?? []),
                        json_encode($node['address'] ?? null),
                        $node['nationality'] ?? null,
                        $node['fin'] ?? null,
                        $node['dateOfBirth'] ?? null,
                        (bool)($node['isUbo'] ?? false) ? 1 : 0,
                        $node['ownershipPct'] ?? null,
                        $node['controlPct'] ?? null,
                        $node['controlType'] ?? null,
                        $node['dataQuality'] ?? 'UNVERIFIED',
                        $node['legalBasis'] ?? null,
                    ]);
                }
                $edgeStmt = $pdo->prepare("INSERT INTO wwft_ubo_edges (structure_id, from_node_id, to_node_id, ownership_pct, control_pct, control_type, evidence_json, legal_basis) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
                foreach ($edges as $edge) {
                    $edgeStmt->execute([
                        $structureId,
                        $edge['from'] ?? '',
                        $edge['to'] ?? '',
                        $edge['ownershipPct'] ?? 0,
                        $edge['controlPct'] ?? 0,
                        $edge['controlType'] ?? '',
                        json_encode($edge['evidence'] ?? null),
                        $edge['legalBasis'] ?? null,
                    ]);
                }
                logAudit($pdo, 'update', 'wwft_ubo_structure', $dossierId, "UBO-structuur bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_ubo_structure', "dossier:$dossierId", [
                    'old' => $oldStructure,
                    'new' => [
                        'client_id' => (int)($body['client_id'] ?? 0),
                        'nodes' => $nodes,
                        'edges' => $edges,
                        'rootNodeId' => $body['rootNodeId'] ?? '',
                        'assessment' => $assessment,
                    ],
                ], (int)$user['id']);

                $newStructure = [
                    'client_id' => (int)($body['client_id'] ?? 0),
                    'nodes' => $nodes,
                    'edges' => $edges,
                    'rootNodeId' => $body['rootNodeId'] ?? '',
                    'assessment' => $assessment,
                ];
                $normalizeStructure = static function (array $structure): string {
                    $assessment = $structure['assessment'] ?? [];
                    return hash('sha256', json_encode([
                        'client_id' => (int)($structure['client_id'] ?? 0),
                        'nodes' => $structure['nodes'] ?? [],
                        'edges' => $structure['edges'] ?? [],
                        'rootNodeId' => $structure['rootNodeId'] ?? '',
                        // Alleen client-gedreven velden: lastAssessedAt/assessedBy
                        // worden door de server gezet en mogen geen wijziging lijken.
                        'assessment' => [
                            'uboIdentified' => (bool)($assessment['uboIdentified'] ?? false),
                            'gaps' => $assessment['gaps'] ?? [],
                            'complexStructure' => (bool)($assessment['complexStructure'] ?? false),
                            'determinationStatus' => $assessment['determinationStatus'] ?? 'NOT_INVESTIGATED',
                            'legalBasis' => $assessment['legalBasis'] ?? [],
                        ],
                    ]));
                };
                $realChange = $normalizeStructure($oldStructure ?? ['client_id' => $newStructure['client_id']])
                    !== $normalizeStructure($newStructure);
                if ($realChange) {
                    wwftTriggerOsrRecheck($pdo, $dossierId, (int)$user['id'], 'de UBO-structuur van het dossier is gewijzigd');
                }
                $pdo->commit();
                return ok(['structure_id' => $structureId]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'regulatory_context') {
            $dossierId = (int)($body['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $context = $body['context'] ?? [];
            if (!is_array($context)) return error('context moet een object zijn.');
            $oldContextStmt = $pdo->prepare("SELECT regime, regime_effective_date, applicable_ruleset_version, transition_rule_version, applicable_articles_json, regulatory_context_json FROM wwft_dossiers WHERE id = ?");
            $oldContextStmt->execute([$dossierId]);
            $oldContextRow = $oldContextStmt->fetch();
            if (!$oldContextRow) return error('Dossier niet gevonden.');
            $oldRegulatoryContext = [
                'regime' => $oldContextRow['regime'],
                'regime_effective_date' => $oldContextRow['regime_effective_date'],
                'applicable_ruleset_version' => $oldContextRow['applicable_ruleset_version'],
                'transition_rule_version' => $oldContextRow['transition_rule_version'],
                'applicable_articles' => json_decode((string)($oldContextRow['applicable_articles_json'] ?? '[]'), true) ?? [],
                'regulatory_context' => json_decode((string)($oldContextRow['regulatory_context_json'] ?? '{}'), true) ?? [],
            ];
            $stmt = $pdo->prepare("
                UPDATE wwft_dossiers
                SET regime = ?, regime_effective_date = ?, applicable_ruleset_version = ?, transition_rule_version = ?, applicable_articles_json = ?, regulatory_context_json = ?
                WHERE id = ?
            ");
            // De artikelen worden server-side afgeleid uit de beoordelingsdatum; het
            // clientveld `applicableArticles` wordt niet overgenomen. De
            // assessmentDate wordt daarnaast in de context opgeslagen zodat de
            // afleiding reproduceerbaar blijft.
            $assessmentDate = $context['assessmentDate'] ?? null;
            $framework = wwftApplicableFramework(is_string($assessmentDate) ? $assessmentDate : null);
            $derived = wwftDerivedRegulatoryContext(is_string($assessmentDate) ? $assessmentDate : null);
            if (!is_array($context['regulatoryContext'] ?? null)) {
                $context['regulatoryContext'] = [];
            }
            if ($assessmentDate !== null) {
                $context['regulatoryContext']['assessmentDate'] = $assessmentDate;
            }
            $context['regulatoryContext']['framework'] = $framework;
            $context['applicableRulesetVersion'] = $derived['applicableRulesetVersion'];
            $applicableArticles = $derived['applicableArticles'];

            $pdo->beginTransaction();
            try {
                $stmt->execute([
                    $framework,
                    $assessmentDate,
                    $derived['applicableRulesetVersion'],
                    $context['transitionRuleVersion'] ?? null,
                    json_encode($applicableArticles),
                    json_encode($context['regulatoryContext']),
                    $dossierId,
                ]);
                logAudit($pdo, 'update', 'wwft_dossiers', $dossierId, "Regulatory context bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_dossiers', "dossier:$dossierId", [
                    'old' => $oldRegulatoryContext,
                    'new' => [
                        'regime' => $framework,
                        'regime_effective_date' => $assessmentDate,
'applicable_ruleset_version' => $derived['applicableRulesetVersion'],
                    'transition_rule_version' => $context['transitionRuleVersion'] ?? null,
                    'applicable_articles' => $applicableArticles,
                        'regulatory_context' => $context['regulatoryContext'],
                    ],
                ], (int)$user['id'], ['source' => 'REGULATORY', 'regime' => $framework]);
                $pdo->commit();
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
            return ok();
        }

        if ($action === 'office_compliance') {
            // Alleen beheerder mag kantoorcompliance instellen
            $user = requireAdmin();
            $requireSecondReview = $body['requireSecondReviewForHigh'] ?? false;
            $defaultReviewerId = $body['defaultReviewerId'] ?? null;

            if ($defaultReviewerId !== null && !is_int($defaultReviewerId)) {
                return error('defaultReviewerId moet een integer zijn.');
            }

            // F7: bewaartermijn in jaren. Valideer; onbekende of verkeerde
            // waarden vallen terug op de standaard in plaats van de opgeslagen
            // instelling onbruikbaar te maken.
            $retentionYears = WWFT_RETENTION_YEARS_DEFAULT;
            if (isset($body['retentionYears'])) {
                $err = validateInt($body['retentionYears'], 'retentionYears', true);
                if ($err !== null) return error($err);
                $retentionYears = (int)$body['retentionYears'];
                if ($retentionYears < WWFT_RETENTION_YEARS_MIN || $retentionYears > WWFT_RETENTION_YEARS_MAX) {
                    return error('retentionYears moet tussen ' . WWFT_RETENTION_YEARS_MIN . ' en ' . WWFT_RETENTION_YEARS_MAX . ' liggen.');
                }
            }

            // Fase 2.3: verwijzing naar het vastgestelde bewaarbeleid (vrije
            // tekst, bijvoorbeeld documenttitel + versie). Lege invoer wist
            // de verwijzing.
            $retentionPolicyReference = null;
            if (isset($body['retentionPolicyReference']) && trim((string)$body['retentionPolicyReference']) !== '') {
                $err = validateString($body['retentionPolicyReference'], 'retentionPolicyReference', 200);
                if ($err !== null) return error($err);
                $retentionPolicyReference = trim((string)$body['retentionPolicyReference']);
            }

            // Bestaande sleutels behouden: dit endpoint overschrijft de hele
            // JSON, dus een merge voorkomt dat een andere instelling stilzwijgend
            // verdwijnt wanneer deze wordt opgeslagen.
            $existing = [];
            $readStmt = $pdo->prepare("SELECT setting_value FROM office_compliance_settings WHERE setting_key = 'compliance'");
            $readStmt->execute();
            $readRow = $readStmt->fetch();
            if ($readRow) {
                $decoded = json_decode((string)$readRow['setting_value'], true);
                if (is_array($decoded)) $existing = $decoded;
            }

            // Fase 4: kantoor-governance (art. 2d, 20a, sancties). Geneste objecten
            // met optionele velden; lege invoer wist het veld. Alleen beheerder;
            // geen gate, alleen registratie voor de toetsbaarheid.
            $governanceSpec = [
                'dailyPolicymaker' => ['name' => 100, 'position' => 120, 'since' => 'date'],
                'complianceOfficer' => ['name' => 100, 'timeAvailable' => 120, 'authority' => 255],
                'auditFunction' => ['auditor' => 100, 'lastReviewAt' => 'date', 'nextReviewAt' => 'date', 'reportReference' => 255],
                'whistleblowing' => ['contact' => 200, 'procedureRef' => 255],
                'sanctionsScreening' => ['lastScreenedAt' => 'date', 'scope' => 255, 'result' => 255],
            ];
            $governanceGroupLabels = [
                'dailyPolicymaker' => 'Dagelijks beleidsbepaler',
                'complianceOfficer' => 'Compliancefunctionaris',
                'auditFunction' => 'Auditfunctie',
                'whistleblowing' => 'Meldpunt',
                'sanctionsScreening' => 'Sanctiescreening',
            ];
            $governanceFieldLabels = [
                'name' => 'naam', 'position' => 'functie', 'since' => 'sinds',
                'timeAvailable' => 'beschikbare tijd', 'authority' => 'bevoegdheid',
                'auditor' => 'controleur', 'lastReviewAt' => 'laatste review',
                'nextReviewAt' => 'volgende review', 'reportReference' => 'rapportverwijzing',
                'contact' => 'contact', 'procedureRef' => 'procedureverwijzing',
                'lastScreenedAt' => 'laatste screening', 'scope' => 'reikwijdte',
                'result' => 'uitslag',
            ];
            $governance = [];
            foreach ($governanceSpec as $group => $fields) {
                $input = $body[$group] ?? null;
                $out = [];
                foreach ($fields as $field => $rule) {
                    $raw = is_array($input) ? trim((string)($input[$field] ?? '')) : '';
                    if ($raw === '') {
                        $out[$field] = null;
                        continue;
                    }
                    $label = $governanceGroupLabels[$group] . ' (' . $governanceFieldLabels[$field] . ')';
                    $err = $rule === 'date'
                        ? validateDateFormat($raw, 'Y-m-d', $label)
                        : validateString($raw, $label, $rule);
                    if ($err !== null) return error($err);
                    $out[$field] = $raw;
                }
                $governance[$group] = $out;
            }

            $settings = array_merge($existing, [
                'requireSecondReviewForHigh' => (bool)$requireSecondReview,
                'defaultReviewerId' => $defaultReviewerId,
                'retentionYears' => $retentionYears,
                'retentionPolicyReference' => $retentionPolicyReference,
            ], $governance);

            $stmt = $pdo->prepare("
                INSERT INTO office_compliance_settings (setting_key, setting_value)
                VALUES ('compliance', ?)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
            ");
            $stmt->execute([json_encode($settings)]);

            logAudit($pdo, 'update', 'office_compliance_settings', 0, "Kantoorcompliance instellingen bijgewerkt", (int)$user['id']);
            return ok($settings);
        }

        if ($action === 'office_documents') {
            // Alleen beheerder mag KRA/risicobeleid vastleggen. Versies worden
            // toegevoegd, niet vervangen: de geschiedenis blijft toetsbaar.
            // approved_by komt uit de sessie, niet uit de request.
            $user = requireAdmin();
            $docType = trim((string)($body['doc_type'] ?? ''));
            if (!in_array($docType, ['risk_assessment', 'policy'], true)) {
                return error("doc_type moet 'risk_assessment' of 'policy' zijn.");
            }
            $version = trim((string)($body['version'] ?? ''));
            if ($version === '') {
                return error('Elke versie heeft een versienummer nodig (bijv. 2026.1).');
            }
            if (mb_strlen($version) > 40) {
                return error('Versie mag maximaal 40 tekens bevatten.');
            }
            $title = trim((string)($body['title'] ?? ''));
            if ($title === '') {
                return error('Elke versie heeft een titel nodig.');
            }
            if (mb_strlen($title) > 200) {
                return error('Titel mag maximaal 200 tekens bevatten.');
            }
            $summary = trim((string)($body['summary'] ?? ''));
            $summary = $summary === '' ? null : $summary;
            $approvedAt = trim((string)($body['approved_at'] ?? ''));
            if ($approvedAt !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $approvedAt)) {
                return error('approved_at moet formaat YYYY-MM-DD hebben.');
            }
            $approvedAt = $approvedAt === '' ? null : $approvedAt;
            $effectiveDate = trim((string)($body['effective_date'] ?? ''));
            if ($effectiveDate !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $effectiveDate)) {
                return error('effective_date moet formaat YYYY-MM-DD hebben.');
            }
            $effectiveDate = $effectiveDate === '' ? null : $effectiveDate;
            $reviewDue = trim((string)($body['review_due_date'] ?? ''));
            if ($reviewDue !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $reviewDue)) {
                return error('review_due_date moet formaat YYYY-MM-DD hebben.');
            }
            $reviewDue = $reviewDue === '' ? null : $reviewDue;
            $evidence = trim((string)($body['evidence_reference'] ?? ''));
            if (mb_strlen($evidence) > 255) {
                return error('Bewijsverwijzing mag maximaal 255 tekens bevatten.');
            }
            $evidence = $evidence === '' ? null : $evidence;

            $stmt = $pdo->prepare("
                INSERT INTO wwft_office_documents
                    (doc_type, version, title, summary, approved_by, approved_at,
                     effective_date, review_due_date, evidence_reference)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                $docType, $version, $title, $summary, (int)$user['id'],
                $approvedAt, $effectiveDate, $reviewDue, $evidence,
            ]);
            $docId = (int)$pdo->lastInsertId();
            logAudit($pdo, 'create', 'wwft_office_documents', $docId, "Kantoordocument $docType $version vastgelegd", (int)$user['id']);
            return ok(['id' => $docId]);
        }

        if ($action === 'staff_compliance') {
            // Opleiding/doorlichting en VOG per medewerker (fase 4). Alleen
            // beheerder; geen gate, alleen registratie. De hele lijst wordt in
            // één keer opgeslagen (upsert per gebruiker).
            $admin = requireAdmin();
            $rows = $body['rows'] ?? null;
            if (!is_array($rows)) return error('rows moet een lijst zijn.');
            $upsert = $pdo->prepare("
                INSERT INTO wwft_staff_compliance
                    (user_id, training_topic, training_at, screened_at, screening_result, vog_valid_until)
                VALUES (?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    training_topic = VALUES(training_topic),
                    training_at = VALUES(training_at),
                    screened_at = VALUES(screened_at),
                    screening_result = VALUES(screening_result),
                    vog_valid_until = VALUES(vog_valid_until)
            ");
            $saved = 0;
            foreach ($rows as $index => $row) {
                $label = 'Rij ' . ((int)$index + 1);
                if (!is_array($row)) return error("$label moet een object zijn.");
                $userId = $row['userId'] ?? null;
                $err = validateExists($pdo, 'users', 'id', $userId, "$label (gebruiker)");
                if ($err !== null) return error($err);
                $get = static function (array $row, string $key): ?string {
                    $value = trim((string)($row[$key] ?? ''));
                    return $value === '' ? null : $value;
                };
                $topic = $get($row, 'trainingTopic');
                $trainingAt = $get($row, 'trainingAt');
                $screenedAt = $get($row, 'screenedAt');
                $screeningResult = $get($row, 'screeningResult');
                $vogUntil = $get($row, 'vogValidUntil');
                $err = collectErrors([
                    $topic !== null ? maxLength($topic, 200, "$label (opleiding)") : null,
                    $trainingAt !== null ? validateDateFormat($trainingAt, 'Y-m-d', "$label (opleidingsdatum)") : null,
                    $screenedAt !== null ? validateDateFormat($screenedAt, 'Y-m-d', "$label (screeningsdatum)") : null,
                    $screeningResult !== null ? maxLength($screeningResult, 120, "$label (screeningsuitslag)") : null,
                    $vogUntil !== null ? validateDateFormat($vogUntil, 'Y-m-d', "$label (VOG geldig tot)") : null,
                ]);
                if ($err !== null) return error($err);
                $upsert->execute([(int)$userId, $topic, $trainingAt, $screenedAt, $screeningResult, $vogUntil]);
                $saved++;
            }
            logAudit($pdo, 'update', 'wwft_staff_compliance', 0, "Medewerkerscompliance bijgewerkt ($saved rijen)", (int)$admin['id']);
            return ok(['saved' => $saved]);
        }

        if ($action === 'ubo_register_check') {
            // UBO-registercontrole vastleggen (art. 4 lid 2, 10c). Eén record per
            // dossier: opslag vervangt de vorige stand in één transactie met audit,
            // zoals de andere WWFT-subentiteiten. checked_by komt uit de sessie.
            $dossierId = (int)($body['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $method = trim((string)($body['method'] ?? ''));
            if (!in_array($method, ['raadpleging', 'uittreksel', 'bevestigingsbrief'], true)) {
                return error("method moet 'raadpleging', 'uittreksel' of 'bevestigingsbrief' zijn.");
            }
            $outcome = trim((string)($body['outcome'] ?? ''));
            if (!in_array($outcome, ['match', 'no_registration', 'discrepancy'], true)) {
                return error("outcome moet 'match', 'no_registration' of 'discrepancy' zijn.");
            }
            $checkedAt = trim((string)($body['checked_at'] ?? ''));
            if ($checkedAt !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $checkedAt)) {
                return error('checked_at moet formaat YYYY-MM-DD hebben.');
            }
            $checkedAt = $checkedAt === '' ? null : $checkedAt;
            $reportedAt = trim((string)($body['reported_to_kvk_at'] ?? ''));
            if ($reportedAt !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $reportedAt)) {
                return error('reported_to_kvk_at moet formaat YYYY-MM-DD hebben.');
            }
            $reportedAt = $reportedAt === '' ? null : $reportedAt;
            $source = trim((string)($body['source'] ?? ''));
            $source = $source === '' ? null : (mb_strlen($source) > 255 ? mb_substr($source, 0, 255) : $source);
            $discrepancy = trim((string)($body['discrepancy_details'] ?? ''));
            $discrepancy = $discrepancy === '' ? null : $discrepancy;
            $kvkRef = trim((string)($body['kvk_reference'] ?? ''));
            $kvkRef = $kvkRef === '' ? null : (mb_strlen($kvkRef) > 120 ? mb_substr($kvkRef, 0, 120) : $kvkRef);
            $notes = trim((string)($body['notes'] ?? ''));
            $notes = $notes === '' ? null : $notes;
            // Bij een discrepantie hoort een terugmelding; zonder is de
            // vastlegging onvolledig en weigert de server.
            if ($outcome === 'discrepancy' && $reportedAt === null) {
                return error('Bij een discrepantie hoort de datum van terugmelding aan de KvK (terugmeldplicht).');
            }

            $pdo->beginTransaction();
            try {
                $oldStmt = $pdo->prepare("SELECT * FROM wwft_ubo_register_checks WHERE dossier_id = ?");
                $oldStmt->execute([$dossierId]);
                $old = $oldStmt->fetch() ?: null;
                $pdo->prepare("DELETE FROM wwft_ubo_register_checks WHERE dossier_id = ?")->execute([$dossierId]);
                $insStmt = $pdo->prepare("
                    INSERT INTO wwft_ubo_register_checks
                        (dossier_id, checked_at, checked_by, method, source, outcome,
                         discrepancy_details, reported_to_kvk_at, kvk_reference, notes)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                $insStmt->execute([
                    $dossierId, $checkedAt, (int)$user['id'], $method, $source,
                    $outcome, $discrepancy, $reportedAt, $kvkRef, $notes,
                ]);
                $checkId = (int)$pdo->lastInsertId();
                logAudit($pdo, 'update', 'wwft_ubo_register_checks', $dossierId, "UBO-registercontrole vastgelegd", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_ubo_register_checks', "dossier:$dossierId", [
                    'old' => $old,
                    'new' => ['id' => $checkId, 'outcome' => $outcome, 'reported_to_kvk_at' => $reportedAt],
                ], (int)$user['id']);
                $pdo->commit();
                return ok(['id' => $checkId]);
            } catch (\Throwable $e) {
                $pdo->rollBack();
                return error($e->getMessage());
            }
        }

        if ($action === 'monitoring_signals') {
            // Eén signaal vastleggen. Signalen zijn gebeurtenissen en worden
            // toegevoegd, niet vervangen: de geschiedenis blijft toetsbaar.
            // recorded_by komt uit de sessie, niet uit de request.
            $dossierId = (int)($body['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $signalDate = trim((string)($body['signal_date'] ?? ''));
            if ($signalDate !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $signalDate)) {
                return error('signal_date moet formaat YYYY-MM-DD hebben.');
            }
            $signalDate = $signalDate === '' ? null : $signalDate;
            $type = trim((string)($body['type'] ?? ''));
            if (mb_strlen($type) > 120) {
                return error('Type mag maximaal 120 tekens bevatten.');
            }
            $type = $type === '' ? null : $type;
            $description = trim((string)($body['description'] ?? ''));
            $description = $description === '' ? null : $description;
            $followUp = trim((string)($body['follow_up'] ?? ''));
            if (mb_strlen($followUp) > 255) {
                return error('Actie mag maximaal 255 tekens bevatten.');
            }
            $followUp = $followUp === '' ? null : $followUp;
            if ($type === null && $description === null) {
                return error('Een signaal heeft een type of een beschrijving nodig.');
            }

            $stmt = $pdo->prepare("
                INSERT INTO wwft_monitoring_signals
                    (dossier_id, signal_date, type, description, follow_up, recorded_by)
                VALUES (?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([$dossierId, $signalDate, $type, $description, $followUp, (int)$user['id']]);
            $signalId = (int)$pdo->lastInsertId();
            logAudit($pdo, 'create', 'wwft_monitoring_signals', $dossierId, "Monitoringsignaal vastgelegd", (int)$user['id']);
            return ok(['id' => $signalId]);
        }

        if ($action === 'retention_purge') {
            // Gecontroleerd wissen na de bewaartermijn (fase 2.3, P1-3).
            // Alleen beheerder; alleen voor dossiers waarvan de termijn is
            // verstreken. Standaard dry-run: de client ziet vooraf exact wat
            // er zou verdwijnen. Een echte purge vereist confirm=true plus de
            // retention_until uit de preview, zodat nooit op basis van een
            // verouderde preview wordt gewist. De audit trail en het
            // purge-logboek blijven altijd intact; persoons- en inhoudsgegevens
            // daarin worden niet opnieuw weggeschreven.
            $admin = requireAdmin();
            $dossierId = (int)($body['dossier_id'] ?? 0);
            if ($dossierId <= 0) return error('Ongeldig dossier_id.');
            $stmt = $pdo->prepare("SELECT * FROM wwft_dossiers WHERE id = ?");
            $stmt->execute([$dossierId]);
            $dossier = $stmt->fetch();
            if (!$dossier) return error('Dossier niet gevonden.', 404);
            $years = wwftRetentionYears($pdo);
            $status = wwftRetentionStatus($dossier, $years);
            if (!$status['eligible']) {
                return error('Voor dit dossier loopt geen bewaartermijn: er is geen eind- of weigeringsdatum vastgelegd.');
            }
            if (!$status['overdue'] || $status['retention_until'] === null) {
                return error('De bewaartermijn is nog niet verstreken (tot ' . ($status['retention_until'] ?? 'onbekend') . ').');
            }
            $retentionUntil = $status['retention_until'];

            // Omvang bepalen: aantallen per tabel, zonder inhoud te lezen.
            // UBO-nodes en -edges hebben geen dossier_id; die hangen via
            // structure_id aan de structuur van dit dossier.
            $purgeCountRows = static function (PDO $pdo, string $table, int $dossierId): int {
                if ($table === 'wwft_ubo_nodes' || $table === 'wwft_ubo_edges') {
                    $stmt = $pdo->prepare("SELECT COUNT(*) FROM `$table` t JOIN `wwft_ubo_structure` s ON s.id = t.structure_id WHERE s.dossier_id = ?");
                } else {
                    $stmt = $pdo->prepare("SELECT COUNT(*) FROM `$table` WHERE dossier_id = ?");
                }
                $stmt->execute([$dossierId]);
                return (int)$stmt->fetchColumn();
            };
            $scopeTables = [];
            foreach (WWFT_PURGE_DELETE_TABLES as $table) {
                $scopeTables[$table] = $purgeCountRows($pdo, $table, $dossierId);
            }
            $suspStmt = $pdo->prepare("SELECT COUNT(*) FROM wwft_suspicions WHERE dossier_id = ? AND description <> ''");
            $suspStmt->execute([$dossierId]);
            $suspicionsAnonymized = (int)$suspStmt->fetchColumn();
            $scope = [
                'dossier_id' => $dossierId,
                'retention_until' => $retentionUntil,
                'policy_years' => $years,
                'basis' => $status['basis'],
                'tables' => $scopeTables,
                'suspicions_anonymized' => $suspicionsAnonymized,
                'dossier_columns_cleared' => WWFT_PURGE_DOSSIER_COLUMNS,
            ];

            $dryRun = !isset($body['dry_run']) || (bool)$body['dry_run'];
            if ($dryRun) {
                return ok(['dry_run' => true, 'purged' => false, 'scope' => $scope]);
            }
            if (($body['confirm'] ?? false) !== true) {
                return error('Bevestig het wissen expliciet met confirm=true.');
            }
            if (trim((string)($body['retention_until'] ?? '')) !== $retentionUntil) {
                return error('De bevestigde termijn komt niet overeen met de berekende termijn; vraag een nieuwe preview op.');
            }

            $scopeJson = json_encode($scope);
            $pdo->beginTransaction();
            try {
                $deleted = [];
                foreach (WWFT_PURGE_DELETE_TABLES as $table) {
                    if ($table === 'wwft_ubo_nodes' || $table === 'wwft_ubo_edges') {
                        $delStmt = $pdo->prepare("DELETE t FROM `$table` t JOIN `wwft_ubo_structure` s ON s.id = t.structure_id WHERE s.dossier_id = ?");
                    } else {
                        $delStmt = $pdo->prepare("DELETE FROM `$table` WHERE dossier_id = ?");
                    }
                    $delStmt->execute([$dossierId]);
                    $deleted[$table] = $delStmt->rowCount();
                }
                // Verdenkingen: alleen de inhoud legen (de kolom is NOT NULL).
                // De melding zelf met referenties blijft bewaard.
                $suspUpd = $pdo->prepare("UPDATE wwft_suspicions SET description = '' WHERE dossier_id = ?");
                $suspUpd->execute([$dossierId]);
                $setClause = implode(', ', array_map(static fn($c) => "`$c` = NULL", WWFT_PURGE_DOSSIER_COLUMNS));
                $dosUpd = $pdo->prepare("UPDATE wwft_dossiers SET $setClause WHERE id = ?");
                $dosUpd->execute([$dossierId]);
                $scope['tables'] = $deleted;
                $logStmt = $pdo->prepare("
                    INSERT INTO wwft_purge_log (dossier_id, purged_by, scope_json, result)
                    VALUES (?, ?, ?, 'completed')
                ");
                $logStmt->execute([$dossierId, (int)$admin['id'], json_encode($scope)]);
                $purgeId = (int)$pdo->lastInsertId();
                // Audit zonder inhoud: alleen aantallen, nooit persoonsgegevens,
                // anders zou de purge zichzelf ongedaan maken via het spoor.
                wwftAudit($pdo, $dossierId, 'purge', 'wwft_dossier', (string)$dossierId, [
                    'old' => null,
                    'new' => [
                        'retention_until' => $retentionUntil,
                        'policy_years' => $years,
                        'tables' => $deleted,
                        'suspicions_anonymized' => $suspicionsAnonymized,
                        'purge_log_id' => $purgeId,
                    ],
                ], (int)$admin['id']);
                logAudit($pdo, 'wwft_retention_purge', 'wwft_dossier', $dossierId, "Bewaartermijn-purge uitgevoerd voor dossier $dossierId (termijn tot $retentionUntil)", (int)$admin['id']);
                $pdo->commit();
                return ok(['dry_run' => false, 'purged' => true, 'purge_id' => $purgeId, 'scope' => $scope]);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                // De mislukking zelf vastleggen, buiten de teruggedraaide
                // transactie, zodat een falende purge toetsbaar blijft.
                try {
                    $failStmt = $pdo->prepare("
                        INSERT INTO wwft_purge_log (dossier_id, purged_by, scope_json, result, error_message)
                        VALUES (?, ?, ?, 'failed', ?)
                    ");
                    $failStmt->execute([$dossierId, (int)$admin['id'], $scopeJson, mb_substr($e->getMessage(), 0, 500)]);
                } catch (Throwable) {
                    // Loggen mag het wissen nooit breken.
                }
                return error('Opschonen mislukt; er is niets verwijderd.');
            }
        }

        return error('Onbekende action.');
    }

    if ($method === 'PUT') {
        $user = requireAuth();
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');

        $stmt = $pdo->prepare("SELECT * FROM wwft_dossiers WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) return error('Dossier niet gevonden.');
        $clientId = (int)$existing['client_id'];
        $prevStatus = (string)$existing['dossier_status'];
        $regime = $existing['regime'] ?? 'WWFT';
        // Reviewtermijn: de server is de enige bron. De datum volgt de risicoklasse
        // vanaf het anker (laatste actualisatie, anders created_at) en een
        // afwijkende clientwaarde wordt geweigerd in plaats van stilzwijgend
        // overschreven, zodat de gebruiker de afwijzing ziet.
        $anchor = wwftReviewAnchorDate(array_merge(
            $existing,
            array_key_exists('last_review_date', $body) && $body['last_review_date'] !== ''
                ? ['last_review_date' => $body['last_review_date']]
                : []
        ));
        // risk_class is NOT NULL: een expliciet leeggemaakte klasse wordt '' (niet
        // vastgesteld) en valt terug op het korte interval.
        if (array_key_exists('risk_class', $body) && $body['risk_class'] === null) {
            $body['risk_class'] = '';
        }
        $effectiveRiskClass = array_key_exists('risk_class', $body)
            ? (string)$body['risk_class']
            : (string)($existing['risk_class'] ?? '');
        $derivedReview = wwftDerivedReviewDate($anchor, $effectiveRiskClass);

        $auditOld = [];
        $auditNew = [];
        $auditFields = [
            'dossier_status', 'risk_class', 'risk_override', 'risk_reason',
            'risk_indicators_reviewed',
            'kvk_number', 'legal_form', 'statutory_name', 'trade_name',
            'entity_address_line', 'entity_postal_code', 'entity_city',
            'entity_country', 'seat_country', 'entity_data_source',
            'purpose', 'conclusion', 'decision', 'acceptance_decision',
            'cdd_form', 'cdd_form_reason',
            'last_review_date', 'last_review_reason', 'next_review_date',
            'relationship_ended_at', 'relationship_refused_at',
            'client_informed_at', 'client_info_method',
            'handler_id', 'reviewer_id',
        ];
        foreach ($auditFields as $field) {
            if ($field === 'next_review_date') {
                // Afgeleid, niet door de client gekozen: alleen vastleggen als de
                // termijn daadwerkelijk verschuift.
                $previous = $existing['next_review_date'] ?? null;
                if ((string)$previous !== $derivedReview) {
                    $auditOld['next_review_date'] = $previous;
                    $auditNew['next_review_date'] = $derivedReview;
                }
                continue;
            }
            if (!array_key_exists($field, $body)) continue;
            $auditOld[$field] = $existing[$field] ?? null;
            $auditNew[$field] = $body[$field] === '' ? null : $body[$field];
        }
        if (array_key_exists('risk_factors', $body)) {
            $auditOld['risk_factors'] = !empty($existing['risk_factors'])
                ? (json_decode((string)$existing['risk_factors'], true) ?? $existing['risk_factors'])
                : [];
            $auditNew['risk_factors'] = is_array($body['risk_factors']) ? $body['risk_factors'] : [];
        }

        $errors = collectErrors([
            isset($body['dossier_status']) ? validateInArray($body['dossier_status'], VALID_WWFT_STATUSES, 'Status dossier') : null,
            isset($body['risk_class']) && $body['risk_class'] !== '' ? validateInArray($body['risk_class'], VALID_WWFT_RISK_CLASSES, 'Risicoklasse') : null,
            array_key_exists('risk_indicators_reviewed', $body) && !is_bool($body['risk_indicators_reviewed']) ? 'De bevestiging van de risico-indicatoren moet een booleaanse waarde zijn.' : null,
            isset($body['acceptance_decision']) && $body['acceptance_decision'] !== '' ? validateInArray($body['acceptance_decision'], VALID_WWFT_ACCEPTANCE_DECISIONS, 'Acceptatiebeslissing') : null,
            isset($body['cdd_form']) && $body['cdd_form'] !== '' ? validateInArray($body['cdd_form'], VALID_WWFT_CDD_FORMS, 'Vorm cliëntenonderzoek') : null,
            array_key_exists('cdd_third_party', $body) ? wwftValidateThirdPartyCdd($pdo, $body['cdd_third_party']) : null,
            isset($body['kvk_number']) ? wwftValidateKvk($body['kvk_number']) : null,
            // Wettelijke minimumgegevens (art. 33 lid 2): bij een rechtspersoon is de
            // statutaire naam verplicht. De overige velden worden in de gate
            // (wwftApprovalBlockers) afgedwongen; de PUT accepteert ze zodat de UI ze
            // kan opslaan zonder een bevestigingspoging te blokkeren.
            isset($body['statutory_name']) && $body['statutory_name'] !== '' && wwftDossierClientCategory($pdo, $id) === 'rechtspersoon' ? maxLength($body['statutory_name'], 200, 'Statutaire naam') : null,
            isset($body['legal_form']) && $body['legal_form'] !== '' && wwftDossierClientCategory($pdo, $id) === 'rechtspersoon' ? maxLength($body['legal_form'], 120, 'Rechtsvorm') : null,
            isset($body['entity_address_line']) && $body['entity_address_line'] !== '' ? maxLength($body['entity_address_line'], 255, 'Vestigingsadres') : null,
            isset($body['entity_postal_code']) && $body['entity_postal_code'] !== '' ? maxLength($body['entity_postal_code'], 20, 'Postcode') : null,
            isset($body['entity_city']) && $body['entity_city'] !== '' ? maxLength($body['entity_city'], 120, 'Plaats van vestiging') : null,
            isset($body['entity_country']) && $body['entity_country'] !== '' ? maxLength($body['entity_country'], 120, 'Land van vestiging') : null,
            isset($body['seat_country']) && $body['seat_country'] !== '' ? maxLength($body['seat_country'], 120, 'Land van statutaire zetel') : null,
            isset($body['next_review_date']) && $body['next_review_date'] !== '' ? validateDateFormat($body['next_review_date'], 'Y-m-d', 'Volgende reviewdatum') : null,
            isset($body['last_review_date']) && $body['last_review_date'] !== '' ? validateDateFormat($body['last_review_date'], 'Y-m-d', 'Laatste reviewdatum') : null,
            isset($body['relationship_ended_at']) && $body['relationship_ended_at'] !== '' ? validateDateFormat($body['relationship_ended_at'], 'Y-m-d', 'Datum einde zakelijke relatie') : null,
            isset($body['relationship_refused_at']) && $body['relationship_refused_at'] !== '' ? validateDateFormat($body['relationship_refused_at'], 'Y-m-d', 'Datum weigering zakelijke relatie') : null,
            isset($body['client_informed_at']) && $body['client_informed_at'] !== '' ? validateDateFormat($body['client_informed_at'], 'Y-m-d', 'Datum cliëntinformatie') : null,
            isset($body['client_info_method']) && $body['client_info_method'] !== '' ? validateInArray($body['client_info_method'], VALID_WWFT_CLIENT_INFO_METHODS, 'Wijze cliëntinformatie') : null,
        ]);
        if ($errors) return error($errors);

        if (array_key_exists('next_review_date', $body)
            && $body['next_review_date'] !== ''
            && $body['next_review_date'] !== $derivedReview
        ) {
            $months = wwftReviewIntervalMonths($effectiveRiskClass);
            return error(
                'De volgende reviewdatum wordt bepaald door het kantoorbeleid: '
                . $months . ' maanden na ' . $anchor . ' is dat ' . $derivedReview . '.'
                . ' Pas zo nodig de laatste reviewdatum of de risicoklasse aan.',
                409
            );
        }

        if (array_key_exists('legal_form', $body)
            && !wwftDossierIsSoleProprietorship($pdo, $id)
            && wwftDossierIsSoleProprietorship($pdo, $id, (string)$body['legal_form'])
            && wwftDossierHasUboClaims($pdo, $id)
        ) {
            return error('Deze rechtsvorm kan geen UBO-structuur hebben. Leg de bestaande structuur eerst expliciet leeg vast.', 409);
        }

        // State-machine: statusovergangen worden afgedwongen.
        if (array_key_exists('dossier_status', $body) && $body['dossier_status'] !== $prevStatus) {
            $err = wwftValidateStatusTransition($prevStatus, $body['dossier_status']);
            if ($err !== null) return error($err);
        }

        $fields = [];
        $params = [];
        foreach (['dossier_status', 'risk_class', 'risk_override', 'risk_reason', 'kvk_number', 'legal_form', 'statutory_name', 'trade_name', 'entity_address_line', 'entity_postal_code', 'entity_city', 'entity_country', 'seat_country', 'entity_data_source', 'purpose', 'conclusion', 'decision', 'acceptance_decision', 'cdd_form', 'cdd_form_reason', 'last_review_date', 'last_review_reason', 'relationship_ended_at', 'relationship_refused_at', 'client_informed_at', 'client_info_method', 'handler_id', 'reviewer_id'] as $f) {
            if (array_key_exists($f, $body)) {
                $fields[] = "$f = ?";
                $params[] = $body[$f] === '' && $f !== 'risk_class' ? null : $body[$f];
            }
        }
        // next_review_date wordt altijd uit het beleid afgeleid, ook als de client
        // het veld niet meestuurt; zo kan een bestaand dossier niet buiten de
        // termijn blijven staan.
        $fields[] = 'next_review_date = ?';
        $params[] = $derivedReview;

        // Acceptatiebeslissing stuurt de levenscyclus: 'weigeren' en 'beeindigen'
        // zetten de bijbehorende datum als die nog niet staat. Zo blijven de
        // meldplicht- en bewaarlogica consistent met het besluit.
        if (array_key_exists('acceptance_decision', $body)) {
            $today = gmdate('Y-m-d');
            if ($body['acceptance_decision'] === 'weigeren') {
                $hasRefused = ($body['relationship_refused_at'] ?? '') !== ''
                    || ($existing['relationship_refused_at'] ?? null) !== null;
                if (!$hasRefused) {
                    $fields[] = 'relationship_refused_at = ?';
                    $params[] = $today;
                }
            }
            if ($body['acceptance_decision'] === 'beeindigen') {
                $hasEnded = ($body['relationship_ended_at'] ?? '') !== ''
                    || ($existing['relationship_ended_at'] ?? null) !== null;
                if (!$hasEnded) {
                    $fields[] = 'relationship_ended_at = ?';
                    $params[] = $today;
                }
            }
        }

        // Behandelaar is verplicht; reviewer is optioneel maar moet een andere persoon zijn.
        if (array_key_exists('handler_id', $body) || array_key_exists('reviewer_id', $body)) {
            $teamStmt = $pdo->prepare("SELECT handler_id, reviewer_id FROM wwft_dossiers WHERE id = ?");
            $teamStmt->execute([$id]);
            $team = $teamStmt->fetch() ?: [];
            $handlerId = array_key_exists('handler_id', $body)
                ? ($body['handler_id'] === '' || $body['handler_id'] === null ? null : (int)$body['handler_id'])
                : (isset($team['handler_id']) ? (int)$team['handler_id'] : null);
            $reviewerId = array_key_exists('reviewer_id', $body)
                ? ($body['reviewer_id'] === '' || $body['reviewer_id'] === null ? null : (int)$body['reviewer_id'])
                : (isset($team['reviewer_id']) ? (int)$team['reviewer_id'] : null);

            if ($handlerId === null) {
                return error('Elk dossier moet een behandelaar hebben.');
            }
            if ($reviewerId !== null && $reviewerId === $handlerId) {
                return error('Reviewer mag niet dezelfde persoon zijn als de behandelaar.');
            }
            // Segregatie van taken: wie al senior-goedkeuring gaf op dit dossier
            // mag niet alsnog als behandelaar worden ingesteld. Alleen relevant
            // wanneer de behandelaar daadwerkelijk wordt gezet.
            if (array_key_exists('handler_id', $body)) {
                $approverStmt = $pdo->prepare("SELECT COUNT(*) FROM wwft_senior_approvals WHERE dossier_id = ? AND approved_by = ?");
                $approverStmt->execute([$id, $handlerId]);
                if ((int)$approverStmt->fetchColumn() > 0) {
                    return error('De behandelaar mag niet dezelfde persoon zijn als een senior-goedkeurder van dit dossier.');
                }
            }
        }
        if (array_key_exists('risk_factors', $body)) {
            $fields[] = "risk_factors = ?";
            $params[] = is_array($body['risk_factors']) ? json_encode($body['risk_factors']) : null;
        }
        // Bevestiging dat de risico-indicatoren zijn nagelopen zonder treffers. De
        // uitspraak is booleaans en mag nooit via de generieke loop (die false als
        // lege string bindt) gezet worden.
        if (array_key_exists('risk_indicators_reviewed', $body)) {
            $fields[] = 'risk_indicators_reviewed = ?';
            $params[] = $body['risk_indicators_reviewed'] ? 1 : 0;
        }
        // Derden-CDD als JSON-blob; null wist (zelf uitgevoerd).
        if (array_key_exists('cdd_third_party', $body)) {
            $fields[] = "cdd_third_party_json = ?";
            $params[] = $body['cdd_third_party'] === null ? null : json_encode($body['cdd_third_party']);
            $auditOld['cdd_third_party'] = wwftDecodeThirdPartyCdd($existing['cdd_third_party_json'] ?? null);
            $auditNew['cdd_third_party'] = $body['cdd_third_party'];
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
            $auditOldSteps = [];
            $auditNewSteps = [];
            // next_review_date staat er altijd bij, dus $fields is nooit leeg.
            $fields[] = "updated_at = CURRENT_TIMESTAMP";
            $params[] = $id;
            $stmt = $pdo->prepare("UPDATE wwft_dossiers SET " . implode(', ', $fields) . " WHERE id = ?");
            $stmt->execute($params);

            if (isset($body['steps'])) {
                $auditStepStmt = $pdo->prepare("SELECT step_number, status, completed_by, completed_at, reference_folder, reference_detail, notes, data FROM wwft_steps WHERE dossier_id = ? FOR UPDATE");
                $auditStepStmt->execute([$id]);
                foreach ($auditStepStmt->fetchAll() as $storedStep) {
                    $stepData = $storedStep['data'] !== null
                        ? (json_decode((string)$storedStep['data'], true) ?? $storedStep['data'])
                        : null;
                    $auditOldSteps[(string)$storedStep['step_number']] = [
                        'status' => $storedStep['status'],
                        'completed_by' => $storedStep['completed_by'] !== null ? (int)$storedStep['completed_by'] : null,
                        'completed_at' => $storedStep['completed_at'],
                        'reference_folder' => $storedStep['reference_folder'],
                        'reference_detail' => $storedStep['reference_detail'],
                        'notes' => $storedStep['notes'],
                        'data' => $stepData,
                    ];
                }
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
                    $prevStepStatus = $cur['status'] ?? 'open';
                    $completedAt = $newStatus === 'gereed'
                        ? ($prevStepStatus === 'gereed' ? $cur['completed_at'] : date('Y-m-d H:i:s'))
                        : null;
                    $completedBy = $newStatus === 'gereed' ? (int)$user['id'] : null;
                    $data = isset($step['data']) && is_array($step['data']) ? json_encode($step['data']) : null;
                    $auditNewSteps[(string)$n] = [
                        'status' => $newStatus,
                        'completed_by' => $completedBy,
                        'completed_at' => $completedAt,
                        'reference_folder' => isset($step['reference_folder']) && $step['reference_folder'] !== '' ? $step['reference_folder'] : null,
                        'reference_detail' => isset($step['reference_detail']) ? mb_substr(trim((string)$step['reference_detail']), 0, 255) : null,
                        'notes' => $step['notes'] ?? null,
                        'data' => $data !== null ? (json_decode($data, true) ?? $data) : null,
                    ];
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
                // Dezelfde gate als wwftWorkflowSnapshot() gebruikt, zodat de
                // snapshot nooit een andere beslissing toont dan wat hier wordt afgedwongen.
                $missing = [];
                $stepStmt = $pdo->prepare("SELECT step_number FROM wwft_steps WHERE dossier_id = ? AND status <> 'gereed'");
                $stepStmt->execute([$id]);
                foreach ($stepStmt->fetchAll() as $r) $missing[] = (int)$r['step_number'];
                $applicableSteps = wwftDossierApplicableSteps($pdo, $id);
                $missing = array_values(array_filter(
                    array_unique(array_filter($missing, fn($n) => $n > 0)),
                    fn($n) => in_array($n, $applicableSteps, true)
                ));

                $blockStmt = $pdo->prepare("
                    SELECT COUNT(*) FROM wwft_mandatory_measures
                    WHERE dossier_id = ? AND blocks_completion = 1
                      AND status NOT IN ('COMPLETED', 'WAIVED', 'NOT_APPLICABLE')
                ");
                $blockStmt->execute([$id]);
                $blockingMeasures = (int)$blockStmt->fetchColumn();

                $cddStmt = $pdo->prepare("SELECT COUNT(*) FROM wwft_cdd_failures WHERE dossier_id = ? AND status = 'OPEN'");
                $cddStmt->execute([$id]);
                $openCdd = (int)$cddStmt->fetchColumn();

                $dossierStmt = $pdo->prepare("SELECT risk_class, handler_id, reviewer_id FROM wwft_dossiers WHERE id = ?");
                $dossierStmt->execute([$id]);
                $dossierRow = $dossierStmt->fetch() ?: [];

                $reasons = wwftApprovalBlockers(
                    $pdo,
                    $id,
                    $missing,
                    $blockingMeasures,
                    $openCdd,
                    (string)($dossierRow['risk_class'] ?? ''),
                    isset($dossierRow['handler_id']) ? (int)$dossierRow['handler_id'] : null,
                    isset($dossierRow['reviewer_id']) ? (int)$dossierRow['reviewer_id'] : null
                );
                if ($reasons) {
                    throw new RuntimeException(implode(' ', $reasons));
                }
            }

            logAudit($pdo, 'update', 'wwft', $id, "WWFT/AMLR-dossier #$id gewijzigd (client $clientId)", (int)$user['id']);
            $changed = [];
            foreach (['dossier_status', 'risk_class', 'risk_override', 'kvk_number', 'legal_form', 'purpose', 'conclusion', 'decision', 'next_review_date', 'relationship_ended_at', 'relationship_refused_at'] as $f) {
                if (array_key_exists($f, $body)) {
                    $changed[$f] = $body[$f] === '' ? null : $body[$f];
                }
            }
            if (isset($body['risk_factors'])) {
                $changed['risk_factors'] = is_array($body['risk_factors']) ? $body['risk_factors'] : [];
            }
            if (isset($body['steps'])) {
                $auditOld['steps'] = $auditOldSteps;
                $auditNew['steps'] = $auditNewSteps;
            }
            wwftAudit($pdo, $id, 'update', 'wwft', (string)$id, [
                'old' => $auditOld,
                'new' => array_merge($auditNew, ['from_status' => $prevStatus]),
            ], (int)$user['id'], ['regime' => $regime]);
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof RuntimeException) {
                return error($e->getMessage());
            }
            throw $e;
        }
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
        return error('Hard verwijderen van WWFT/AMLR-dossiers is tijdelijk uitgeschakeld om gegevensverlies te voorkomen.', 409);
    }

    return error('Methode niet toegestaan.');
}
