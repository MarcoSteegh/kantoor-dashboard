<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/wwft-ubo-policy.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/Simplicate.php';
require_once __DIR__ . '/sync-functions.php';

/**
 * Kernstappen van het cliëntonderzoek: altijd van toepassing (doel/aard,
 * risico, vastlegging, actualisatie). Deze staan bewust vóór
 * handleApiRequest(): handleApiRequest beëindigt het request met exit, dus
 * alleen constanten en functies die vóór die return gedefinieerd staan zijn
 * gegarandeerd beschikbaar. Functies worden door PHP gehoisted, constanten
 * niet.
 */
const WWFT_STEPS_CORE = [5, 6, 7, 8];

/** Structuurstappen die alleen voor rechtspersonen/organisaties gelden. */
const WWFT_STEPS_STRUCTURE = [1, 2, 3, 4];

/** Open Source Research — canonieke waarden (gelijk aan wwft-osr.ts). */
const WWFT_OSR_SUBJECT_TYPES = ['CLIENT', 'UBO', 'AUTHORIZED_PERSON'];
const WWFT_OSR_CATEGORIES = ['identiteit', 'financieel', 'strafrechtelijk', 'insolventie', 'toezicht', 'internationaal'];
const WWFT_OSR_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'CLEAR', 'HIT', 'INCONCLUSIVE', 'NOT_APPLICABLE'];
const WWFT_OSR_OUTCOMES = ['PENDING', 'CLEAR', 'INCONCLUSIVE', 'HIT'];
const WWFT_OSR_IDENTITY_MATCH = ['', 'exact', 'waarschijnlijk', 'niet_hetzelfde'];
const WWFT_OSR_SOURCE_TYPES = ['', 'officieel', 'nieuws', 'sociaal', 'onbekend'];
const WWFT_OSR_RELIABILITIES = ['', 'A', 'B', 'C', 'D'];
const WWFT_OSR_RELEVANCE = ['', 'relevant', 'niet_relevant'];
const WWFT_OSR_RISK_CATEGORIES = ['', 'integriteit'];

handleApiRequest(function($method, $query, $body) {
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

            $dossiers = [];
            foreach ($rows as $row) {
                $item = wwftDecodeDossier($row);
                $id = (int)$row['id'];
                $item['steps_total'] = $counts[$id]['total'] ?? 8;
                $item['steps_done'] = $counts[$id]['done'] ?? 0;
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
            $stmt = $pdo->prepare("SELECT * FROM wwft_suspicions WHERE dossier_id = ? ORDER BY detected_at DESC");
            $stmt->execute([$dossierId]);
            return ok($stmt->fetchAll());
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
            return ok([
                'research' => $research ? wwftNormalizeOsrResearch($research) : null,
                'hits' => $hits,
            ]);
        }

        if ($action === 'office_compliance') {
            $stmt = $pdo->prepare("SELECT setting_value FROM office_compliance_settings WHERE setting_key = 'compliance'");
            $stmt->execute();
            $row = $stmt->fetch();
            if (!$row) {
                return ok([
                    'requireSecondReviewForHigh' => false,
                    'defaultReviewerId' => null,
                    'retentionYears' => WWFT_RETENTION_YEARS_DEFAULT,
                ]);
            }
            $settings = json_decode($row['setting_value'], true);
            if (!is_array($settings)) $settings = [];
            return ok([
                'requireSecondReviewForHigh' => $settings['requireSecondReviewForHigh'] ?? false,
                'defaultReviewerId' => $settings['defaultReviewerId'] ?? null,
                'retentionYears' => wwftRetentionYears($pdo),
            ]);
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
                'total' => count($rows),
                'eligible' => $eligible,
                'overdue' => $overdue,
                'dossiers' => $rows,
            ]);
        }

        if ($action === 'audit_trail') {
            $dossierId = (int)($query['dossier_id'] ?? 0);
            $limit = min((int)($query['limit'] ?? 50), 100);
            $offset = max((int)($query['offset'] ?? 0), 0);
            $stmt = $pdo->prepare("SELECT * FROM wwft_audit_trail WHERE dossier_id = ? ORDER BY timestamp DESC, id DESC LIMIT ? OFFSET ?");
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
            if (isset($body['nextSearchAt']) && $body['nextSearchAt'] !== null && $body['nextSearchAt'] !== '') {
                $nextSearchAt = (string)$body['nextSearchAt'];
                $nextSearchAtTs = strtotime($nextSearchAt);
                if ($nextSearchAtTs === false) return error('Ongeldige nextSearchAt.');
                $nextSearchAt = date('Y-m-d', $nextSearchAtTs);
            }
            $logEntry = null;
            if (isset($body['logEntry']) && is_array($body['logEntry'])) {
                $logEntry = $body['logEntry'];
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

            // Segregatie van taken: de reviewer bevestigt de bevinding; de
            // onderzoeker (found_by) kan de eigen bevinding niet bevestigen.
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
                    return error('De onderzoeker kan de eigen bevinding niet bevestigen.', 409);
                }

                if ($outcome === 'INCONCLUSIVE') {
                    $researchStmt = $pdo->prepare("SELECT next_search_at FROM wwft_open_source_research WHERE dossier_id = ?");
                    $researchStmt->execute([$dossierId]);
                    $researchRow = $researchStmt->fetch();
                    $motivation = trim((string)($hitRow['relevance_note'] ?? ''));
                    $hasDeadline = $researchRow !== false && $researchRow['next_search_at'] !== null;
                    if ($motivation === '' || !$hasDeadline) {
                        $pdo->rollBack();
                        return error('Een onbesliste bevinding vereist een toelichting op het onderzoeksdossier en een heronderzoek-datum.', 422);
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
                    INSERT INTO wwft_dossiers (client_id, regime, regime_effective_date, applicable_ruleset_version, dossier_status, risk_class, kvk_number, legal_form, created_by, handler_id, reviewer_id)
                    VALUES (?, 'WWFT', CURRENT_DATE, 'WWFT-2023', 'nieuw', 'standaard', ?, ?, ?, ?, ?)
                ");
                $stmt->execute([
                    $clientId,
                    $kvk !== '' ? $kvk : null,
                    $legalForm !== '' ? $legalForm : null,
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
                         source_form, source_form_version, identified_at, identified_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                $suspicionSnapshotColumns = 'id, suspicion_id, type, detected_at, detected_by, status, str_reported_at, str_reference, legal_basis';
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
                    INSERT INTO wwft_suspicions (dossier_id, suspicion_id, type, description, detected_at, detected_by, status, str_reported_at, str_reference, legal_basis)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            $allowedDeterminationStatus = ['NOT_INVESTIGATED', 'INFORMATION_MISSING', 'CONFLICTING_INFORMATION', 'CANNOT_BE_ESTABLISHED', 'SENIOR_OFFICIAL_DESIGNATED'];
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
            // De server leidt het regime af uit de beoordelingsdatum; het
            // clientveld `framework` wordt niet blind overgenomen. De
            // assessmentDate wordt daarnaast in de context opgeslagen zodat de
            // afleiding reproduceerbaar blijft.
            $assessmentDate = $context['assessmentDate'] ?? null;
            $framework = wwftApplicableFramework(is_string($assessmentDate) ? $assessmentDate : null);
            if (!is_array($context['regulatoryContext'] ?? null)) {
                $context['regulatoryContext'] = [];
            }
            if ($assessmentDate !== null) {
                $context['regulatoryContext']['assessmentDate'] = $assessmentDate;
            }
            $context['regulatoryContext']['framework'] = $framework;

            $pdo->beginTransaction();
            try {
                $stmt->execute([
                    $framework,
                    $assessmentDate,
                    $context['applicableRulesetVersion'] ?? null,
                    $context['transitionRuleVersion'] ?? null,
                    json_encode($context['applicableArticles'] ?? []),
                    json_encode($context['regulatoryContext']),
                    $dossierId,
                ]);
                logAudit($pdo, 'update', 'wwft_dossiers', $dossierId, "Regulatory context bijgewerkt", (int)$user['id']);
                wwftAudit($pdo, $dossierId, 'update', 'wwft_dossiers', "dossier:$dossierId", [
                    'old' => $oldRegulatoryContext,
                    'new' => [
                        'regime' => $framework,
                        'regime_effective_date' => $assessmentDate,
                        'applicable_ruleset_version' => $context['applicableRulesetVersion'] ?? null,
                        'transition_rule_version' => $context['transitionRuleVersion'] ?? null,
                        'applicable_articles' => $context['applicableArticles'] ?? [],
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

            $settings = array_merge($existing, [
                'requireSecondReviewForHigh' => (bool)$requireSecondReview,
                'defaultReviewerId' => $defaultReviewerId,
                'retentionYears' => $retentionYears,
            ]);

            $stmt = $pdo->prepare("
                INSERT INTO office_compliance_settings (setting_key, setting_value)
                VALUES ('compliance', ?)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
            ");
            $stmt->execute([json_encode($settings)]);

            logAudit($pdo, 'update', 'office_compliance_settings', 0, "Kantoorcompliance instellingen bijgewerkt", (int)$user['id']);
            return ok($settings);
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
            'kvk_number', 'legal_form', 'purpose', 'conclusion', 'decision',
            'last_review_date', 'next_review_date',
            'relationship_ended_at', 'relationship_refused_at',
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
            isset($body['kvk_number']) ? wwftValidateKvk($body['kvk_number']) : null,
            isset($body['next_review_date']) && $body['next_review_date'] !== '' ? validateDateFormat($body['next_review_date'], 'Y-m-d', 'Volgende reviewdatum') : null,
            isset($body['last_review_date']) && $body['last_review_date'] !== '' ? validateDateFormat($body['last_review_date'], 'Y-m-d', 'Laatste reviewdatum') : null,
            isset($body['relationship_ended_at']) && $body['relationship_ended_at'] !== '' ? validateDateFormat($body['relationship_ended_at'], 'Y-m-d', 'Datum einde zakelijke relatie') : null,
            isset($body['relationship_refused_at']) && $body['relationship_refused_at'] !== '' ? validateDateFormat($body['relationship_refused_at'], 'Y-m-d', 'Datum weigering zakelijke relatie') : null,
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
        foreach (['dossier_status', 'risk_class', 'risk_override', 'risk_reason', 'kvk_number', 'legal_form', 'purpose', 'conclusion', 'decision', 'last_review_date', 'relationship_ended_at', 'relationship_refused_at', 'handler_id', 'reviewer_id'] as $f) {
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
    if (trim((string)($decoded['legal_form'] ?? '')) === '' && isset($row['client_legal_form'])) {
        $decoded['legal_form'] = $row['client_legal_form'];
    }
    unset($decoded['client_legal_form']);
    $decoded['handler_id'] = $row['handler_id'] !== null ? (int)$row['handler_id'] : null;
    $decoded['reviewer_id'] = $row['reviewer_id'] !== null ? (int)$row['reviewer_id'] : null;
    $decoded['risk_factors'] = isset($row['risk_factors']) && $row['risk_factors'] !== ''
        ? json_decode($row['risk_factors'], true)
        : [];
    if (isset($row['applicable_articles_json'])) {
        $decoded['applicable_articles'] = $row['applicable_articles_json'] !== ''
            ? json_decode($row['applicable_articles_json'], true)
            : [];
        unset($decoded['applicable_articles_json']);
    }
    if (isset($row['regulatory_context_json'])) {
        $decoded['regulatory_context'] = $row['regulatory_context_json'] !== ''
            ? json_decode($row['regulatory_context_json'], true)
            : [];
        unset($decoded['regulatory_context_json']);
    }
    // Dossierteam in camelCase, zoals het domeintype DossierTeam verwacht.
    // Alleen gevuld wanneer er een handler is: zonder handler is er geen team.
    if ($decoded['handler_id'] !== null) {
        $decoded['team'] = ['handlerId' => $decoded['handler_id']];
        if ($decoded['reviewer_id'] !== null) {
            $decoded['team']['reviewerId'] = $decoded['reviewer_id'];
        }
    }
    return $decoded;
}

/**
 * Schrijf een rij naar de WWFT/AMLR-specifieke audit trail.
 * Naast de generieke audit_log (logAudit) voorziet dit de juridische
 * context (regime, workflowversie, bron) die voor de toezichthouder
 * relevant is.
 */
function wwftAudit(
    PDO $pdo,
    int $dossierId,
    string $action,
    string $entity,
    string $entityId,
    array $details,
    int $userId,
    array $opts = []
): void {
    // Deze functie hoort binnen de transactie van de mutatie te worden
    // aangeroepen. Een fout hier gooien we door, zodat de mutatie terugdraait
    // in plaats van een wijziging zonder juridisch spoor achter te laten.
    $regime = $opts['regime'] ?? 'WWFT';
    $stmt = $pdo->prepare("SELECT regime FROM wwft_dossiers WHERE id = ?");
    $stmt->execute([$dossierId]);
    $dbRegime = $stmt->fetchColumn();
    if ($dbRegime !== false) {
        $regime = (string)$dbRegime;
    }
    $stmt = $pdo->prepare("
        INSERT INTO wwft_audit_trail
            (dossier_id, user_id, action, entity, entity_id, field, old_value_json, new_value_json, source, regime, workflow_version, calculation_version, ip_address, user_agent)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    $stmt->execute([
        $dossierId,
        $userId,
        mb_substr($action, 0, 100),
        mb_substr($entity, 0, 50),
        mb_substr((string)$entityId, 0, 100),
        isset($opts['field']) ? mb_substr((string)$opts['field'], 0, 100) : null,
        isset($details['old']) ? json_encode($details['old']) : null,
        isset($details['new']) ? json_encode($details['new']) : null,
        $opts['source'] ?? 'USER',
        $regime,
        $opts['workflow_version'] ?? 'v1.0',
        $opts['calculation_version'] ?? null,
        getClientIp() ?: null,
        mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 65535),
    ]);
}

/**
 * Valideer een CDD-faalfout tegen juridische invarianten (Art. 21/57).
 * Canonical validatie — moet overeenkomen met validateCddFailure() in wwft-workflow-engine.ts.
 * > UBO_CANNOT_BE_ESTABLISHED vereist gedocumenteerde onderzoeksstappen;
 * > een Art. 21-consequentie is NIET hetzelfde als een STR-melding.
 * Retourneert array van overtredingen (leeg = geldig).
 */
function validateCddFailure(array $failure): array {
    $violations = [];
    $type = $failure['type'] ?? '';
    $steps = $failure['investigationSteps'] ?? [];
    $consequence = $failure['consequence'] ?? '';

    if ($type === 'UBO_CANNOT_BE_ESTABLISHED') {
        if (!is_array($steps) || $steps === []) {
            $violations[] = 'UBO_CANNOT_BE_ESTABLISHED vereist gedocumenteerde onderzoeksstappen (investigationSteps) conform Art. 57.';
        }
        if (is_array($steps)) {
            foreach ($steps as $step) {
                if ($step !== null && is_object($step) || is_array($step)) {
                    $result = is_object($step) ? ($step->result ?? null) : ($step['result'] ?? null);
                    if (!in_array($result, ['SUCCESS', 'FAILED', 'PARTIAL'], true)) {
                        $violations[] = 'Onderzoeksstappen moeten een resultaat (SUCCESS/FAILED/PARTIAL) hebben.';
                        break;
                    }
                }
            }
        }
    }
    if ($type === 'SENIOR_OFFICIAL_DESIGNATED' && $consequence === 'BLOCK_RELATIONSHIP') {
        $violations[] = 'SENIOR_OFFICIAL_DESIGNATED (Art. 57) beëindigt de relatie niet; het is een wettelijke uitweg na uitputting van middelen.';
    }
    return $violations;
}

/**
 * Afgeleide, leidende classificatie van het toepasselijke regime.
 *
 * AMLR (Verordening (EU) 2024/1624) is van toepassing op beoordelingen vanaf
 * 2027-07-10; daarvoor geldt de WWFT. Deze grensdatum is een bestaand juridisch
 * gegeven en geen nieuwe interpretatie. De grensdatum staat ook in
 * RulesetEngine.config (wwft-ruleset-engine.ts) — beide implementaties moeten
 * gelijk blijven.
 *
 * @param string|null $assessmentDatum ISO-datum; null/ongeldig valt terug op WWFT
 */
function wwftApplicableFramework(?string $assessmentDatum): string
{
    $amlrDate = '2027-07-10';
    if ($assessmentDatum === null || trim($assessmentDatum) === '') {
        return 'WWFT';
    }
    $ts = strtotime($assessmentDatum);
    if ($ts === false) {
        return 'WWFT';
    }
    return $ts >= strtotime($amlrDate) ? 'AMLR' : 'WWFT';
}

/**
 *zet een DB-rij om naar het camelContract van WwftMandatoryMeasure.
 */
/**
 * Normaliseer een rij uit wwft_risk_factors naar camelCase, zoals het frontend-
 * type WwftRiskFactorRecord verwacht. SELECT * levert snake_case.
 */
function wwftNormalizeRiskFactor(array $row): array
{
    $value = $row['value_json'] ?? null;
    $decodedValue = ($value === null || $value === '') ? null : json_decode((string)$value, true);
    return [
        'id' => isset($row['id']) ? (int)$row['id'] : null,
        'dossierId' => isset($row['dossier_id']) ? (int)$row['dossier_id'] : null,
        'factorId' => $row['factor_id'] ?? '',
        'category' => $row['category'] ?? '',
        'code' => $row['code'] ?? '',
        'label' => $row['label'] ?? '',
        'description' => $row['description'] ?? null,
        'impact' => $row['impact'] ?? '',
        'value' => $decodedValue,
        'source' => $row['source'] ?? null,
        'assessedAt' => $row['assessed_at'] ?? null,
        'assessedBy' => isset($row['assessed_by']) ? (int)$row['assessed_by'] : null,
        'legalBasis' => $row['legal_basis'] ?? null,
        'version' => $row['version'] ?? null,
    ];
}

function wwftNormalizeOsrResearch(array $row): array
{
    $log = json_decode((string)($row['research_log'] ?? '[]'), true);
    return [
        'id' => isset($row['id']) ? (int)$row['id'] : null,
        'dossierId' => isset($row['dossier_id']) ? (int)$row['dossier_id'] : null,
        'status' => $row['status'] ?? 'NOT_STARTED',
        'researchLog' => is_array($log) ? $log : [],
        'nextSearchAt' => $row['next_search_at'] ?? null,
        'lastRunAt' => $row['last_run_at'] ?? null,
        'lastRunBy' => isset($row['last_run_by']) ? (int)$row['last_run_by'] : null,
        'reviewedBy' => isset($row['reviewed_by']) ? (int)$row['reviewed_by'] : null,
        'reviewedAt' => $row['reviewed_at'] ?? null,
    ];
}

function wwftNormalizeOsrHit(array $row): array
{
    return [
        'id' => isset($row['id']) ? (int)$row['id'] : null,
        'dossierId' => isset($row['dossier_id']) ? (int)$row['dossier_id'] : null,
        'subjectType' => $row['subject_type'] ?? '',
        'subjectId' => $row['subject_id'] ?? '',
        'subjectLabel' => $row['subject_label'] ?? '',
        'category' => $row['category'] ?? '',
        'query' => $row['query'] ?? '',
        'sourceName' => $row['source_name'] ?? '',
        'url' => $row['url'] ?? null,
        'title' => $row['title'] ?? null,
        'foundAt' => $row['found_at'] ?? null,
        'foundBy' => isset($row['found_by']) ? (int)$row['found_by'] : null,
        'identityMatch' => $row['identity_match'] ?? '',
        'sourceType' => $row['source_type'] ?? '',
        'sourceReliability' => $row['source_reliability'] ?? '',
        'wwftRelevance' => $row['wwft_relevance'] ?? '',
        'relevanceNote' => $row['relevance_note'] ?? null,
        'riskFactorCategory' => $row['risk_factor_category'] ?? '',
        'outcome' => $row['outcome'] ?? 'PENDING',
        'confirmedBy' => isset($row['confirmed_by']) ? (int)$row['confirmed_by'] : null,
        'confirmedAt' => $row['confirmed_at'] ?? null,
    ];
}

/**
 * Houd de RF_ADVERSE-risicofactor in lijn met bevestigde OSR-bevindingen.
 * Een bevestigde HIT met risicocategorie "integriteit" en een echte identiteit
 * levert de risicofactor op; zolang er geen bevestigde bevinding meer openstaat
 * wordt de factor verwijderd. Hierdoor wordt de factor niet weggespoeld door
 * de replace-all-save van de algemene risicofactoren (POST risk_factors).
 */
function wwftOsrReconcileFactors(PDO $pdo, int $dossierId, int $assessedBy = 0): void
{
    $stmt = $pdo->prepare("
        SELECT id FROM wwft_osr_hits
        WHERE dossier_id = ?
          AND outcome = 'HIT'
          AND confirmed_at IS NOT NULL
          AND risk_factor_category = 'integriteit'
          AND (identity_match = 'exact' OR identity_match = 'waarschijnlijk')
        LIMIT 1
    ");
    $stmt->execute([$dossierId]);
    $hasAdverse = $stmt->fetchColumn() !== false;

    if ($hasAdverse) {
        $check = $pdo->prepare("SELECT id FROM wwft_risk_factors WHERE dossier_id = ? AND factor_id = 'RF_ADVERSE' AND source = 'SCREENING'");
        $check->execute([$dossierId]);
        if (!$check->fetch()) {
            $insert = $pdo->prepare("
                INSERT INTO wwft_risk_factors (dossier_id, factor_id, category, code, label, description, impact, value_json, source, assessed_at, assessed_by, legal_basis, version)
                VALUES (?, 'RF_ADVERSE', 'CUSTOMER', 'adverse', ?, ?, 'HIGHER', NULL, 'SCREENING', NOW(), ?, 'INTERNAL_POLICY', '1.0')
            ");
            $insert->execute([
                $dossierId,
                RiskFactorRegistryLabel(),
                'Negatieve berichtgeving (bevestigde Open Source Research-bevinding)',
                $assessedBy,
            ]);
        }
        $syncStatus = $pdo->prepare("UPDATE wwft_open_source_research SET status = 'HIT' WHERE dossier_id = ? AND status <> 'HIT'");
        $syncStatus->execute([$dossierId]);
    } else {
        $delete = $pdo->prepare("DELETE FROM wwft_risk_factors WHERE dossier_id = ? AND factor_id = 'RF_ADVERSE' AND source = 'SCREENING'");
        $delete->execute([$dossierId]);
    }
}

function RiskFactorRegistryLabel(): string
{
    return 'Klant of UBO met negatieve berichtgeving (bevestigde Open Source Research-bevinding)';
}

/**
 * Takenlijst-voorstel: als er al een OSR-regel voor het dossier bestaat, wordt
 * bij een gewijzigde UBO-structuur of identificatie een taak "Open Source
 * Research herhalen" aangemaakt. Er wordt nooit automatisch gezocht; de taak
 * is alleen een signaal voor de behandelaar. Duplicaten worden voorkomen: op
 * hetzelfde dossier mag geen openstaande taak met dezelfde titel bestaan.
 */
function wwftTriggerOsrRecheck(PDO $pdo, int $dossierId, int $userId, string $reason): void
{
    $stmt = $pdo->prepare("
        SELECT r.next_search_at, d.handler_id, c.client_number
        FROM wwft_open_source_research r
        JOIN wwft_dossiers d ON d.id = r.dossier_id
        LEFT JOIN clients c ON c.id = d.client_id
        WHERE r.dossier_id = ?
    ");
    $stmt->execute([$dossierId]);
    $research = $stmt->fetch();
    if (!$research) return;

    $title = 'Open Source Research herhalen (gewijzigde gegevens)';
    $dossierRef = ($research['client_number'] !== null && $research['client_number'] !== '')
        ? (string)$research['client_number']
        : (string)$dossierId;

    $dup = $pdo->prepare("SELECT id FROM tasks WHERE title = ? AND dossier_id = ? AND status <> 'Afgerond' LIMIT 1");
    $dup->execute([$title, $dossierRef]);
    if ($dup->fetch()) return;

    $deadline = $research['next_search_at'] !== null && $research['next_search_at'] !== ''
        ? (string)$research['next_search_at']
        : date('Y-m-d', strtotime('+30 days'));
    $assignee = $research['handler_id'] !== null ? (int)$research['handler_id'] : $userId;

    $insert = $pdo->prepare("INSERT INTO tasks (title, status, deadline, user_id, notes, dossier_id) VALUES (?, 'In voorbereiding', ?, ?, ?, ?)");
    $insert->execute([
        $title,
        $deadline,
        $assignee,
        'Wijziging: ' . $reason . '. Heronderzoek via Open Source Research is aanbevolen; er is niet automatisch gezocht.',
        $dossierRef,
    ]);
    $taskId = (int)$pdo->lastInsertId();
    logAudit($pdo, 'create', 'task', $taskId, 'Taak "Open Source Research herhalen" aangemaakt (dossier ' . $dossierRef . ')', $userId);
}

/**
 * Compacte signatuur van identificatieregistraties, om een no-op-save (de
 * frontend stuurt de hele lijst altijd opnieuw) niet als wijziging te melden.
 */
function wwftIdentitySignature(array $rows): string
{
    $slim = array_map(static function (array $row): array {
        return [
            (string)($row['person_key'] ?? $row['personKey'] ?? ''),
            (string)($row['role'] ?? ''),
            (string)($row['full_name'] ?? $row['fullName'] ?? ''),
            (string)($row['address_line'] ?? ''),
            (string)($row['postal_code'] ?? ''),
            (string)($row['city'] ?? ''),
            (string)($row['phone_mobile'] ?? ''),
            (string)($row['email'] ?? ''),
            (string)($row['verification_method'] ?? ''),
            (string)($row['document_type'] ?? ''),
            (string)($row['document_number'] ?? ''),
            (string)($row['document_issue_place'] ?? ''),
            (string)($row['document_valid_until'] ?? ''),
            (string)($row['birth_date'] ?? ''),
            (string)($row['gender'] ?? ''),
            (string)($row['nationality'] ?? ''),
        ];
    }, $rows);
    usort($slim, static fn (array $a, array $b): int => strcmp(implode('|', $a), implode('|', $b)));
    return hash('sha256', json_encode($slim));
}

function wwftNormalizeMeasure(array $row): array
{
    $profiles = json_decode((string)($row['applies_to_profiles'] ?? '[]'), true);
    $actions = json_decode((string)($row['required_actions'] ?? '[]'), true);
    return [
        'id' => isset($row['id']) ? (int)$row['id'] : null,
        'measureId' => $row['measure_id'] ?? '',
        'type' => $row['type'] ?? '',
        'legalBasis' => $row['legal_basis'] ?? '',
        'label' => $row['label'] ?? '',
        'description' => (string)($row['description'] ?? ''),
        'blocksCompletion' => (bool)($row['blocks_completion'] ?? false),
        'prohibitsRelationship' => (bool)($row['prohibits_relationship'] ?? false),
        'requiresSeniorApproval' => (bool)($row['requires_senior_approval'] ?? false),
        'appliesToProfiles' => is_array($profiles) ? $profiles : [],
        'requiredActions' => is_array($actions) ? $actions : [],
        'completed' => (bool)($row['completed'] ?? false),
        'status' => $row['status'] ?? 'PENDING',
        'completedAt' => $row['completed_at'] ?? null,
        'completedBy' => isset($row['completed_by']) ? (int)$row['completed_by'] : null,
        'evidenceDocId' => isset($row['evidence_doc_id']) ? (int)$row['evidence_doc_id'] : null,
    ];
}

function wwftMeasureRequirementsHash(array $measure): string
{
    $decodeList = static function (mixed $value): array {
        if (is_array($value)) return $value;
        if (!is_string($value) || $value === '') return [];
        $decoded = json_decode($value, true);
        return is_array($decoded) ? $decoded : [];
    };
    $requirements = [
        'measureId' => (string)($measure['measure_id'] ?? $measure['measureId'] ?? ''),
        'type' => (string)($measure['type'] ?? ''),
        'legalBasis' => (string)($measure['legal_basis'] ?? $measure['legalBasis'] ?? ''),
        'label' => (string)($measure['label'] ?? ''),
        'description' => (string)($measure['description'] ?? ''),
        'blocksCompletion' => !empty($measure['blocks_completion'] ?? $measure['blocksCompletion']),
        'prohibitsRelationship' => !empty($measure['prohibits_relationship'] ?? $measure['prohibitsRelationship']),
        'requiresSeniorApproval' => !empty($measure['requires_senior_approval'] ?? $measure['requiresSeniorApproval']),
        'appliesToProfiles' => $decodeList($measure['applies_to_profiles'] ?? $measure['appliesToProfiles'] ?? []),
        'requiredActions' => $decodeList($measure['required_actions'] ?? $measure['requiredActions'] ?? []),
    ];
    return hash('sha256', json_encode($requirements, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
}

function wwftMeasureApprovalKey(string $measureId, string $requirementsHash): string
{
    return $measureId . ':' . $requirementsHash;
}

function wwftSeniorApprovalMap(PDO $pdo, int $dossierId): array
{
    $stmt = $pdo->prepare("SELECT measure_id, requirements_hash, approved_by, approved_at, approval_note FROM wwft_senior_approvals WHERE dossier_id = ? ORDER BY approved_at DESC, id DESC");
    $stmt->execute([$dossierId]);
    $approvals = [];
    foreach ($stmt->fetchAll() as $row) {
        $key = wwftMeasureApprovalKey((string)$row['measure_id'], (string)$row['requirements_hash']);
        $approvals[$key] ??= $row;
    }
    return $approvals;
}

function wwftPendingSeniorApprovals(PDO $pdo, int $dossierId): int
{
    $stmt = $pdo->prepare("SELECT * FROM wwft_mandatory_measures WHERE dossier_id = ? AND requires_senior_approval = 1");
    $stmt->execute([$dossierId]);
    $requiredMeasures = [];
    foreach ($stmt->fetchAll() as $measure) {
        $requiredMeasures[(string)$measure['measure_id']] = $measure;
    }
    foreach (wwftRequiredSeniorMeasures($pdo, $dossierId) as $measureId => $measure) {
        $requiredMeasures[$measureId] ??= $measure;
    }
    $approvals = wwftSeniorApprovalMap($pdo, $dossierId);
    $pending = 0;
    foreach ($requiredMeasures as $measure) {
        $key = wwftMeasureApprovalKey(
            (string)($measure['measure_id'] ?? $measure['measureId'] ?? ''),
            wwftMeasureRequirementsHash($measure)
        );
        if (!isset($approvals[$key])) $pending++;
    }
    return $pending;
}

/**
 * Sjablonen voor de verplichte maatregelen die de server uit een
 * screeningbevinding afleidt.
 *
 * De waarden moeten overeenkomen met MandatoryMeasureRegistry in
 * wwft-registries.ts; de server blijft de enige bron van waarheid.
 * Alleen bevestigde bevindingen leiden tot een maatregel: een potentiële
 * sanctiematch of een adverse-media-melding is op zichzelf geen grond voor een
 * verplichte maatregel en verhoogt het risico niet automatisch.
 */

/**
 * Normaliseer een client-datetime naar MySQL-formaat 'Y-m-d H:i:s'.
 *
 * De frontend stuurt ISO-8601 inclusief tijdzone (bv. 2026-09-29T15:11:01+02:00),
 * wat MySQL 8 in STRICT_TRANS_TABLES weigert met "Incorrect datetime value".
 * MariaDB accepteert dezelfde string stilzwijgend, dus dit liep alleen in CI
 * mis. PHP's DateTime interpreteert de offset en zet om naar UTC, zodat de
 * opgeslagen waarde eenduidig is ongeacht de tijdzone van de client.
 */
function wwftNormalizeDateTime(mixed $value): ?string
{
    if ($value === null || $value === '' || is_bool($value) || is_array($value)) return null;
    // Al DateTimeImmutable kent setTimezone(); DateTimeInterface niet.
    if ($value instanceof DateTime) {
        return DateTimeImmutable::createFromFormat('U', (string)$value->getTimestamp())
            ->setTimezone(new DateTimeZone('UTC'))
            ->format('Y-m-d H:i:s');
    }
    if ($value instanceof DateTimeImmutable) {
        return $value->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
    if (!is_string($value)) return null;

    $value = trim($value);
    // Alvast gangbare MySQL-notatie ongemoeid laten.
    if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $value)) return $value;

    try {
        $dt = new DateTimeImmutable($value);
    } catch (Exception) {
        return null;
    }
    return $dt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}

/**
 * Valideer één identificatieregistratie van een natuurlijk persoon
 * (Wwft art. 10-13).
 *
 * De verplichte velden zijn de kern van de identificatie: wie de persoon is,
 * op welk document die identiteit is vastgesteld en tot wanneer dat document
 * geldig is. Contactgegevens, adres, geboorteplaats, geslacht en nationaliteit
 * worden vastgelegd als ze bekend zijn, maar blokkeren de goedkeuring niet:
 * het Wwft vereist geen nationaliteit of geslacht voor de identificatie.
 *
 * Retourneert array van overtredingen (leeg = geldig).
 *
 * @return list<string>
 */
function validateIdentityVerification(array $person): array
{
    $violations = [];

    $violations = array_merge($violations, array_filter([
        validateString($person['fullName'] ?? null, 'Naam van de geïdentificeerde persoon', 200),
        validateInArray($person['role'] ?? null, VALID_WWFT_IDENTITY_ROLES, 'Rol van de geïdentificeerde persoon'),
        validateInArray($person['documentType'] ?? null, VALID_WWFT_IDENTITY_DOCUMENT_TYPES, 'Aard identiteitsbewijs'),
        validateString($person['documentNumber'] ?? null, 'Nummer van het identiteitsbewijs', 100),
    ], static fn(?string $error): bool => $error !== null));

    // Optionele datumvelden: als gevuld moet het een geldige datum zijn.
    // identifiedAt en documentValidUntil zijn verplicht: zonder
    // identificatiedatum kan de gate niet rekenen en zonder geldigheidsduur
    // zou een verlopen bewijs ongemerkt blijven staan.
    foreach (['documentIssueDate', 'birthDate'] as $field) {
        $value = $person[$field] ?? null;
        if ($value === null || $value === '') continue;
        $dateError = validateDateFormat($value, 'Y-m-d', 'Datum (' . $field . ')');
        if ($dateError !== null) $violations[] = $dateError;
    }
    foreach (['identifiedAt' => 'Identificatiedatum', 'documentValidUntil' => 'Geldigheidsduur van het identiteitsbewijs'] as $field => $label) {
        $value = $person[$field] ?? null;
        if ($value === null || $value === '') {
            $violations[] = $label . ' is verplicht.';
            continue;
        }
        $dateError = validateDateFormat($value, 'Y-m-d', $label);
        if ($dateError !== null) $violations[] = $dateError;
    }

    if (!empty($person['email'])) {
        $emailError = validateEmail($person['email'], 'E-mailadres');
        if ($emailError !== null) $violations[] = $emailError;
    }

    if (!empty($person['gender'])) {
        $genderError = validateInArray($person['gender'], VALID_WWFT_IDENTITY_GENDERS, 'Geslacht');
        if ($genderError !== null) $violations[] = $genderError;
    }

    // Maxima komen uit de kolomdefinities van migratie 052; een langere waarde
    // zou de INSERT met een verkeerde datalengte mislukken in plaats van met een
    // begrijpelijke melding.
    foreach ([
        'addressLine' => ['Adres', 255],
        'postalCode' => ['Postcode', 20],
        'city' => ['Woonplaats', 120],
        'phoneFixed' => ['Vast telefoonnummer', 40],
        'phoneMobile' => ['Mobiel telefoonnummer', 40],
        'verificationMethod' => ['Wijze van verificatie', 120],
        'documentIssuePlace' => ['Plaats van afgifte', 120],
        'birthPlace' => ['Geboorteplaats', 120],
        'nationality' => ['Nationaliteit', 120],
        'evidenceReference' => ['Bewijsverwijzing', 255],
    ] as $field => [$label, $max]) {
        if (!array_key_exists($field, $person) || $person[$field] === null || $person[$field] === '') continue;
        $error = validateString($person[$field], $label, $max);
        if ($error !== null) $violations[] = $error;
    }

    // Het identiteitsbewijs moet op de datum van identificatie nog geldig
    // zijn. Een verlopen bewijs op de identificatiedatum is een
    // tegenstrijdigheid in de eigen vastlegging, geen administratief detail.
    $validUntil = wwftNormalizeDate($person['documentValidUntil'] ?? null);
    if ($validUntil !== null) {
        $identifiedAt = wwftNormalizeDate($person['identifiedAt'] ?? null) ?? gmdate('Y-m-d');
        if ($validUntil < $identifiedAt) {
            $violations[] = 'Het identiteitsbewijs was op de identificatiedatum al verlopen.';
        }
    }

    return $violations;
}

/**
 * Normaliseer een datum (YYYY-MM-DD). In tegenstelling tot
 * wwftNormalizeDateTime() wordt hier geen tijdzone-conversie gedaan: het gaat
 * om een kalenderdatum zoals die op het identificatieformulier staat, niet om
 * een tijdstip. Een niet-ISO-notatie of ongeldige datum geeft null, zodat de
 * verplichte velden expliciet als lege string door de aanroeper kunnen worden
 * afgekeurd.
 */
function wwftNormalizeDate(mixed $value): ?string
{
    if ($value === null || $value === '' || is_bool($value) || is_array($value)) return null;
    if ($value instanceof DateTimeInterface) {
        return $value->format('Y-m-d');
    }
    if (!is_string($value)) return null;
    $value = trim($value);
    if (validateDateFormat($value, 'Y-m-d') !== null) return null;
    return $value;
}

/** Geeft null terug voor een lege of niet-ingevulde waarde. */
function wwftNullIfBlank(mixed $value): ?string
{
    if ($value === null || is_bool($value) || is_array($value)) return null;
    $value = trim((string)$value);
    return $value === '' ? null : $value;
}

function wwftDerivedMeasures(array $finding): array
{
    $type = (string)($finding['type'] ?? '');
    $status = (string)($finding['status'] ?? '');

    if ($type === 'PEP_MATCH' && $status === 'CONFIRMED_MATCH') {
        return [[
            'measureId' => 'PEP_ENHANCED_CDD',
            'type' => 'PEP_MEASURES',
            'legalBasis' => 'AMLR Art. 42',
            'label' => 'PEP Enhanced Due Diligence',
            'description' => 'Senior management approval, source of wealth/funds verification, enhanced ongoing monitoring',
            'blocksCompletion' => true,
            'prohibitsRelationship' => false,
            'requiresSeniorApproval' => true,
            'appliesToProfiles' => ['LOW', 'STANDARD', 'HIGH', 'UNDETERMINED'],
            'requiredActions' => [
                'SENIOR_APPROVAL',
                'SOURCE_OF_WEALTH_VERIFICATION',
                'SOURCE_OF_FUNDS_VERIFICATION',
                'ENHANCED_MONITORING',
                'INCREASED_REVIEW_FREQUENCY',
            ],
            'status' => 'PENDING',
        ]];
    }

    // POTENTIAL_SANCTIONS_MATCH en ADVERSE_MEDIA leiden bewust nergens toe.
    return [];
}

function wwftRequiredSeniorMeasures(PDO $pdo, int $dossierId): array
{
    $stmt = $pdo->prepare("SELECT type, status FROM wwft_screening_findings WHERE dossier_id = ?");
    $stmt->execute([$dossierId]);
    $measures = [];
    foreach ($stmt->fetchAll() as $finding) {
        foreach (wwftDerivedMeasures($finding) as $measure) {
            if (!empty($measure['requiresSeniorApproval'])) {
                $measures[(string)$measure['measureId']] = $measure;
            }
        }
    }
    return $measures;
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

/**
 * State-machine voor de WWFT/AMLR werkstroom. Een statusovergang mag
 * alleen binnen de toegestane matrix; terminale statussen zijn bevroren.
 */
/**
 * Werkstroom-overgangsmatrix voor dossierstatussen. Eén bron van waarheid:
 * de PUT-validering én de werkstroom-snapshot voor de frontend stammen hiervan af.
 */
function wwftStatusTransitions(): array
{
    return [
        'nieuw' => ['in_onderzoek', 'goedgekeurd', 'geweigerd', 'verlopen', 'herbeoordeling'],
        'in_onderzoek' => ['goedgekeurd', 'geweigerd', 'verlopen', 'herbeoordeling'],
        'herbeoordeling' => ['in_onderzoek', 'goedgekeurd', 'geweigerd', 'verlopen'],
        'goedgekeurd' => ['herbeoordeling', 'verlopen'],
        'geweigerd' => [],
        'verlopen' => ['in_onderzoek', 'herbeoordeling'],
    ];
}

function wwftValidateStatusTransition(string $from, string $to): ?string
{
    $allowed = wwftStatusTransitions()[$from] ?? [];
    if (!in_array($to, $allowed, true)) {
        return "Statusovergang '$from' → '$to' is niet toegestaan in de WWFT/AMLR-werkstroom.";
    }
    return null;
}

/**
 * Eén bron van waarheid voor de goedkeuringsgate.
 *
 * Inhoudsvereisten voor goedkeuring: een dossier kan pas goedgekeurd worden
 * als de kern van het cliëntonderzoek daadwerkelijk is vastgelegd. Zonder deze
 * check kon een dossier van aanmaak tot 'goedgekeurd' lopen met een lege
 * conclusie, zonder doel van de relatie en zonder enige stapnotitie.
 *
 * Vereist op dossierniveau (art. 33 Wwft): doel en aard van de relatie, de
 * conclusie van het onderzoek en het besluit. Het KvK-nummer is alleen vereist
 * wanneer de cliënt als geregistreerde entiteit is vastgelegd; een dossier
 * zonder rechtsvom heeft geen registratienummer om te vullen.
 *
 * Vereist per afgeronde stap: een notitie of een dossierverwijzing. De vaste
 * opslagmap (reference_folder = "P0 - WWFT") staat standaard ingevuld en telt
 * daarom niet als vastlegging.
 *
 * Vereist daarnaast minimaal één vastgelegde identificatie en verificatie van
 * een natuurlijk persoon (Wwft art. 10-13), met een identiteitsbewijs dat op
 * de identificatiedatum nog geldig was. Dit is een zelfstandig onderdeel en
 * geen stapnotitie: het hoort in wwft_identity_verifications, niet in de
 * data van een onderzoeksstap.
 *
 * @return list<string>
 */
function wwftMissingApprovalContent(PDO $pdo, int $dossierId): array
{
    $reasons = [];

    $stmt = $pdo->prepare("SELECT purpose, conclusion, decision, kvk_number FROM wwft_dossiers WHERE id = ?");
    $stmt->execute([$dossierId]);
    $dossier = $stmt->fetch() ?: [];

    $required = [
        'purpose' => 'Vul het doel en de aard van de zakelijke relatie in.',
        'conclusion' => 'Leg de conclusie van het cliëntonderzoek vast.',
        'decision' => 'Leg het besluit vast.',
    ];
    foreach ($required as $field => $message) {
        if (trim((string)($dossier[$field] ?? '')) === '') {
            $reasons[] = $message;
        }
    }

    $legalForm = wwftEffectiveDossierLegalForm($pdo, $dossierId);
    if ($legalForm !== '' && trim((string)($dossier['kvk_number'] ?? '')) === '') {
        $reasons[] = 'Vul het KvK-nummer in van de cliënt (' . $legalForm . ').';
    }

    $stepStmt = $pdo->prepare("
        SELECT step_number
        FROM wwft_steps
        WHERE dossier_id = ? AND status = 'gereed'
          AND COALESCE(TRIM(notes), '') = ''
          AND COALESCE(TRIM(reference_detail), '') = ''
        ORDER BY step_number
    ");
$stepStmt->execute([$dossierId]);
        $applicableSteps = wwftDossierApplicableSteps($pdo, $dossierId);
        $emptySteps = array_values(array_filter(
            array_map(
                static fn(array $row): int => (int)$row['step_number'],
                $stepStmt->fetchAll()
            ),
            static fn(int $n): bool => in_array($n, $applicableSteps, true)
        ));
        if ($emptySteps) {
        $reasons[] = 'Stappen zonder vastlegging (geen notitie en geen dossierverwijzing): '
            . implode(', ', $emptySteps) . '. Leg per stap vast wat is onderzocht en waar het is vastgelegd.';
    }

    // Identificatie en verificatie (Wwft art. 10-13) is een zelfstandig
    // onderdeel naast de onderzoeksstappen: een zakelijke relatie mag pas
    // worden aangegaan als de cliënt en de eventuele vertegenwoordiging, de
    // UBO of een contactpersoon is geïdentificeerd. Zonder deze vastlegging
    // ontbreekt de grondslag van het hele cliëntenonderzoek.
    $identityStmt = $pdo->prepare("
        SELECT person_key, full_name, document_valid_until
        FROM wwft_identity_verifications
        WHERE dossier_id = ?
        ORDER BY role, full_name, id
    ");
    $identityStmt->execute([$dossierId]);
    $identities = $identityStmt->fetchAll();
    if (count($identities) === 0) {
        $reasons[] = 'Leg de identificatie en verificatie van de cliënt vast voordat je goedkeurt (Wwft art. 10-13).';
    } else {
        // Een identiteitsbewijs dat op de identificatiedatum nog geldig was,
        // maar nu verlopen is, mag niet onopgemerkt blijven: het is dan niet
        // meer aantoonbaar dat de identificatie actueel is.
        $today = gmdate('Y-m-d');
        $expired = [];
        foreach ($identities as $identity) {
            $validUntil = wwftNormalizeDate($identity['document_valid_until'] ?? null);
            if ($validUntil !== null && $validUntil < $today) {
                $expired[] = (string)$identity['full_name'] . ' (verliep ' . $validUntil . ')';
            }
        }
        if ($expired) {
            $reasons[] = 'Verlopen identiteitsbewijs, heridentificatie nodig: ' . implode(', ', $expired) . '.';
        }
    }

    return $reasons;
}

/** Kernstappen van het cliëntonderzoek: altijd van toepassing (doel/aard, risico, vastlegging, actualisatie). */
const WWFT_STEPS_CORE = [5, 6, 7, 8];

/** Structuurstappen die alleen voor rechtspersonen/organisaties gelden. */
const WWFT_STEPS_STRUCTURE = [1, 2, 3, 4];

/** Kernstappen van het cliëntonderzoek: altijd van toepassing (doel/aard, risico, vastlegging, actualisatie). */
const WWFT_STEPS_CORE = [5, 6, 7, 8];

/** Structuurstappen die alleen voor rechtspersonen/organisaties gelden. */
const WWFT_STEPS_STRUCTURE = [1, 2, 3, 4];

/**
 * Categorie van de cliënt die bepaalt welke onderzoeksstappen van toepassing
 * zijn (cliëntenonderzoek voor natuurlijke personen, Wwft/AMLR):
 *
 * - 'particulier':   natuurlijke persoon zonder onderneming (bijv. alleen een
 *                    aangifte inkomstenbelasting) -> identificatie en verificatie
 *                    plus de kernstappen 5 t/m 8. De structuurstappen (KvK,
 *                    Organogram, Tekenbevoegden, UBO) zijn niet van toepassing:
 *                    KvK-controle hoort bij een KvK-inschrijving en UBO-bepaling
 *                    geldt alleen voor niet-natuurlijke personen.
 * - 'eenmanszaak':   ondernemende natuurlijke persoon -> de KvK-controle (stap
 *                    1) is wél van toepassing; Organogram, Tekenbevoegden en UBO
 *                    blijven niet van toepassing.
 * - 'rechtspersoon': rechtspersonen en overige organisaties -> alle 8 stappen.
 *
 * Ontbrekende gegevens worden conservatief behandeld: zonder duidelijke
 * natuurlijke-persoon-kenmerken geldt het volledige stappenonderzoek (eerder
 * te veel dan te weinig vastgelegd).
 */
function wwftDossierClientCategory(PDO $pdo, int $dossierId, ?string $legalFormOverride = null): string
{
    $legalForm = wwftEffectiveDossierLegalForm($pdo, $dossierId, $legalFormOverride);
    if ($legalForm === 'eenmanszaak') {
        return 'eenmanszaak';
    }
    if ($legalForm !== '') {
        // Elke andere (ook onbekende) rechtsvorm is een rechtspersoon/organisatie:
        // volledig onderzoek.
        return 'rechtspersoon';
    }
    $stmt = $pdo->prepare('SELECT c.type FROM wwft_dossiers d JOIN clients c ON c.id = d.client_id WHERE d.id = ?');
    $stmt->execute([$dossierId]);
    $clientType = trim((string)$stmt->fetchColumn());
    if ($clientType === 'person') {
        return 'particulier';
    }
    return 'rechtspersoon';
}

/** De nummers van de onderzoeksstappen die voor dit dossier van toepassing zijn. */
function wwftDossierApplicableSteps(PDO $pdo, int $dossierId, ?string $legalFormOverride = null): array
{
    $category = wwftDossierClientCategory($pdo, $dossierId, $legalFormOverride);
    if ($category === 'particulier') {
        return WWFT_STEPS_CORE;
    }
    if ($category === 'eenmanszaak') {
        return array_merge([1], WWFT_STEPS_CORE);
    }
    return range(1, WWFT_MAX_STEP);
}

/**
 * Geeft de lijst met redenen terug waarom een dossier niet goedgekeurd kan
 * worden; een lege lijst betekent dat goedkeuring mogelijk is. Deze ene
 * functie wordt zowel door de GET-snapshot (advies aan de UI) als door de
 * PUT-mutatie (daadwerkelijke afdwinging) gebruikt, zodat de UI nooit een
 * andere beslissing kan tonen dan wat de server daadwerkelijk afdwingt.
 *
 * @return list<string>
 */
function wwftApprovalBlockers(
    PDO $pdo,
    int $dossierId,
    array $missingSteps,
    int $blockingMeasures,
    int $openCddFailures,
    string $riskClass,
    ?int $handlerId,
    ?int $reviewerId
): array {
    $reasons = [];

    if (count($missingSteps) > 0) {
        $reasons[] = 'Alle toepasselijke stappen dienen gereed te zijn (nog open: ' . implode(', ', $missingSteps) . ').';
    }
    foreach (wwftMissingApprovalContent($pdo, $dossierId) as $contentReason) {
        $reasons[] = $contentReason;
    }
    if ($blockingMeasures > 0) {
        $reasons[] = 'Niet alle verplichte maatregelen zijn afgerond (' . $blockingMeasures . ' blokkerend).';
    }
    $pendingSeniorApprovals = wwftPendingSeniorApprovals($pdo, $dossierId);
    if ($pendingSeniorApprovals > 0) {
        $reasons[] = 'Senior-goedkeuring ontbreekt voor ' . $pendingSeniorApprovals . ' verplichte maatregel(en).';
    }
    if ($openCddFailures > 0) {
        $reasons[] = 'Openstaande CDD-failures: ' . $openCddFailures . '.';
    }

    // Tweede beoordeling bij HIGH risico, indien de kantoorprocedure dat voorschrijft.
    if ($riskClass === 'hoog' && wwftRequiresSecondReview($pdo)) {
        if ($reviewerId === null || $reviewerId === 0) {
            $reasons[] = 'Een tweede beoordelaar is verplicht voor HIGH-risico dossiers. Stel een reviewer in voordat u goedkeurt.';
        } elseif ($handlerId !== null && $handlerId !== 0 && $reviewerId === $handlerId) {
            $reasons[] = 'De reviewer mag niet dezelfde persoon zijn als de behandelaar.';
        }
    }

    return $reasons;
}

/**
 * Reviewtermijn per risicoklasse (kantoorbeleid, AMLR art. 26 lid 2):
 * hoog risico jaarlijks, standaard risico elke twee jaar, laag risico elke vijf
 * jaar. Een ontbrekende of onbekende risicoklasse valt terug op het korte
 * interval: zolang de risico's niet zijn vastgesteld, blijft het jaarlijkse
 * interval gelden.
 */
function wwftReviewIntervalMonths(?string $riskClass): int
{
    switch (strtolower(trim((string)$riskClass))) {
        case 'laag':
            return 60;
        case 'standaard':
            return 24;
        case 'hoog':
            return 12;
        default:
            return 12;
    }
}

/**
 * Leidt de volgende reviewdatum af: anker plus interval, afgerond op de eerste
 * dag van de maand. In UTC gerekend zodat de datum niet met de tijdzone van
 * server of client verschuift (1 maart 00:00 CET zou anders 28 februari
 * worden).
 */
function wwftDerivedReviewDate(string $anchorDate, ?string $riskClass): string
{
    $months = wwftReviewIntervalMonths($riskClass);
    $utc = new DateTimeZone('UTC');
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', substr(trim($anchorDate), 0, 10), $utc);
    if ($date === false) {
        $date = new DateTimeImmutable('today', $utc);
    }
    return $date
        ->modify('first day of this month')
        ->modify('+' . $months . ' months')
        ->format('Y-m-d');
}

/**
 * Anker voor de reviewtermijn: de laatst vastgelegde actualisatie, anders de
 * aanmaakdatum van het dossier. Zo schuift de termijn niet mee bij het opslaan
 * van een ongerelateerd dossierveld.
 */
function wwftReviewAnchorDate(array $dossier): string
{
    $last = trim((string)($dossier['last_review_date'] ?? ''));
    if ($last !== '') {
        return $last;
    }
    $created = substr(trim((string)($dossier['created_at'] ?? '')), 0, 10);
    return $created !== '' ? $created : date('Y-m-d');
}

/** Kantoorbrede instelling: is een tweede beoordeling vereist voor HIGH risico? */
function wwftRequiresSecondReview(PDO $pdo): bool
{
    $stmt = $pdo->prepare("SELECT setting_value FROM office_compliance_settings WHERE setting_key = 'compliance'");
    $stmt->execute();
    $row = $stmt->fetch();
    if (!$row) return false;
    $settings = json_decode($row['setting_value'], true);
    return (bool)($settings['requireSecondReviewForHigh'] ?? false);
}

/**
 * Kantoorbrede bewaartermijn in jaren (F7). Leid het bestaan van de termijn
 * af uit de expliciete levenscyclusdata op het dossier (relationship_ended_at /
 * relationship_refused_at), nooit uit de dossierstatus: 'verlopen' of
 * 'goedgekeurd' zegt niets over het einde van de relatie.
 *
 * @return array{policy_years: int, base_date: string|null, basis: string|null, retention_until: string|null, eligible: bool, overdue: bool, days_remaining: int|null, next_review_date: string|null}
 */
function wwftRetentionStatus(array $dossier, int $years): array
{
    $endedAt = $dossier['relationship_ended_at'] ?? null;
    $refusedAt = $dossier['relationship_refused_at'] ?? null;
    $baseDate = null;
    $basis = null;
    if ($endedAt !== null && $endedAt !== '') {
        $baseDate = (string)$endedAt;
        $basis = 'relationship_ended_at';
    } elseif ($refusedAt !== null && $refusedAt !== '') {
        $baseDate = (string)$refusedAt;
        $basis = 'relationship_refused_at';
    }

    $retentionUntil = null;
    $overdue = false;
    $daysRemaining = null;
    if ($baseDate !== null) {
        try {
            $start = new DateTimeImmutable($baseDate);
            $until = $start->modify('+' . $years . ' years');
            $retentionUntil = $until->format('Y-m-d');
            $today = new DateTimeImmutable('today');
            $overdue = $until < $today;
            $daysRemaining = (int)$today->diff($until)->format('%r%a');
        } catch (\Throwable $e) {
            // Onleesbare datum: geen termijn afleiden, blijf conservatief.
            $retentionUntil = null;
            $overdue = false;
            $daysRemaining = null;
        }
    }

    $nextReview = $dossier['next_review_date'] ?? null;

    return [
        'policy_years' => $years,
        'base_date' => $baseDate,
        'basis' => $basis,
        'retention_until' => $retentionUntil,
        // Zonder eind- of weigeringsdatum loopt de bewaartermijn nog niet: de
        // relatie bestaat immers nog.
        'eligible' => $baseDate !== null,
        'overdue' => $overdue,
        'days_remaining' => $daysRemaining,
        'next_review_date' => $nextReview !== null && $nextReview !== '' ? (string)$nextReview : null,
    ];
}

/** Kantoorbrede bewaartermijn (F7), uit de compliance-instellingen. */
function wwftRetentionYears(PDO $pdo): int
{
    $stmt = $pdo->prepare("SELECT setting_value FROM office_compliance_settings WHERE setting_key = 'compliance'");
    $stmt->execute();
    $row = $stmt->fetch();
    if (!$row) return WWFT_RETENTION_YEARS_DEFAULT;
    $settings = json_decode((string)$row['setting_value'], true);
    if (!is_array($settings)) return WWFT_RETENTION_YEARS_DEFAULT;
    $years = $settings['retentionYears'] ?? null;
    if (!is_int($years) || $years < WWFT_RETENTION_YEARS_MIN || $years > WWFT_RETENTION_YEARS_MAX) {
        return WWFT_RETENTION_YEARS_DEFAULT;
    }
    return $years;
}

/**
 * Werkstroom-snapshot voor de detailweergave. De server is de enige bron van
 * waarheid: de frontend spiegelt uitsluitend wat hier staat, zodat er geen
 * tweede state machine in de UI ontstaat. De gate-condities komen uit
 * wwftApprovalBlockers(), dezelfde functie die de PUT-mutatie afdwingt.
 */
function wwftWorkflowSnapshot(PDO $pdo, array $dossier): array
{
    $status = $dossier['dossier_status'] ?? 'nieuw';
    $allowed = wwftStatusTransitions()[$status] ?? [];

    $missingSteps = [];
    foreach (($dossier['steps'] ?? []) as $step) {
        if (($step['status'] ?? 'open') !== 'gereed') {
            $missingSteps[] = (int)($step['step_number'] ?? 0);
        }
    }
    // Alleen de voor dit dossier toepasselijke stappen tellen: structuurstappen
    // die niet van toepassing zijn (particulier/eenmanszaak) staan niet in de
    // lijst van openstaande stappen en worden ook niet door de gate geëist.
    $applicableSteps = wwftDossierApplicableSteps($pdo, (int)$dossier['id']);
    $missingSteps = array_values(array_filter(
        array_unique(array_filter($missingSteps, fn($n) => $n > 0)),
        fn($n) => in_array($n, $applicableSteps, true)
    ));

    $blockingMeasures = [];
    $id = (int)$dossier['id'];
    $blockStmt = $pdo->prepare("
        SELECT measure_id, type, label, status
        FROM wwft_mandatory_measures
        WHERE dossier_id = ? AND blocks_completion = 1
          AND status NOT IN ('COMPLETED', 'WAIVED', 'NOT_APPLICABLE')
        ORDER BY created_at
    ");
    $blockStmt->execute([$id]);
    foreach ($blockStmt->fetchAll() as $row) {
        $blockingMeasures[] = [
            'measure_id' => $row['measure_id'],
            'type' => $row['type'],
            'label' => $row['label'],
            'status' => $row['status'],
        ];
    }

    $openCddFailures = [];
    $cddStmt = $pdo->prepare("
        SELECT failure_id, type, details, status
        FROM wwft_cdd_failures
        WHERE dossier_id = ? AND status = 'OPEN'
        ORDER BY detected_at
    ");
    $cddStmt->execute([$id]);
    foreach ($cddStmt->fetchAll() as $row) {
        $openCddFailures[] = [
            'failure_id' => $row['failure_id'],
            'type' => $row['type'],
            'details' => $row['details'],
            'status' => $row['status'],
        ];
    }

    $approvalBlockedReasons = [];
    if (in_array('goedgekeurd', $allowed, true)) {
        $approvalBlockedReasons = wwftApprovalBlockers(
            $pdo,
            $id,
            $missingSteps,
            count($blockingMeasures),
            count($openCddFailures),
            (string)($dossier['risk_class'] ?? ''),
            isset($dossier['handler_id']) ? (int)$dossier['handler_id'] : null,
            isset($dossier['reviewer_id']) ? (int)$dossier['reviewer_id'] : null
        );
    }

    $nextReview = $dossier['next_review_date'] ?? null;
    $reviewDue = false;
    if ($nextReview !== null && $nextReview !== '') {
        $reviewDue = $nextReview <= date('Y-m-d');
    }
    // Reviewbeleid meeleveren zodat de UI geen eigen interval of datum
    // hoeft te berekenen (AMLR art. 26 lid 2).
    $reviewAnchor = wwftReviewAnchorDate($dossier);
    $derivedReview = wwftDerivedReviewDate($reviewAnchor, (string)($dossier['risk_class'] ?? ''));
    $reviewInPolicy = ($nextReview === null || $nextReview === '') || ((string)$nextReview === $derivedReview);

    // Identificatie en verificatie (Wwft art. 10-13) is een zelfstandig
    // onderdeel naast de onderzoeksstappen. De snapshot meldt welke personen
    // zijn vastgelegd en of het identiteitsbewijs nog geldig is, zodat de UI
    // dit kan tonen zonder de lijst apart te hoeven ophalen.
    $identityStmt = $pdo->prepare("
        SELECT person_key, full_name, role, document_type, document_valid_until
        FROM wwft_identity_verifications
        WHERE dossier_id = ?
        ORDER BY role, full_name, id
    ");
    $identityStmt->execute([$id]);
    $identityToday = gmdate('Y-m-d');
    $identityVerifications = [];
    foreach ($identityStmt->fetchAll() as $row) {
        $validUntil = wwftNormalizeDate($row['document_valid_until'] ?? null);
        $identityVerifications[] = [
            'person_key' => (string)$row['person_key'],
            'full_name' => (string)$row['full_name'],
            'role' => (string)$row['role'],
            'document_type' => (string)$row['document_type'],
            'document_valid_until' => $validUntil,
            'document_expired' => $validUntil !== null && $validUntil < $identityToday,
        ];
    }

    return [
        'allowed_statuses' => $allowed,
        'approval_ready' => in_array('goedgekeurd', $allowed, true) && $approvalBlockedReasons === [],
        'approval_blocked_reasons' => $approvalBlockedReasons,
        'missing_steps' => $missingSteps,
        'client_category' => wwftDossierClientCategory($pdo, (int)$dossier['id']),
        'applicable_steps' => $applicableSteps,
        'blocking_measures' => $blockingMeasures,
        'open_cdd_failures' => $openCddFailures,
        'identity_verifications' => $identityVerifications,
        'review_due' => $reviewDue,
        // De datum waarop review_due is gebaseerd meeleveren, zodat de UI dit
        // snapshot niet naast de dossierkolom hoeft te lezen.
        'next_review_date' => $nextReview !== '' ? $nextReview : null,
        'last_review_date' => ($dossier['last_review_date'] ?? null) ?: null,
        'review_interval_months' => wwftReviewIntervalMonths((string)($dossier['risk_class'] ?? '')),
        'review_anchor_date' => $reviewAnchor,
        'derived_review_date' => $derivedReview,
        // False bij een bestaand dossier waarvan de opgeslagen datum afwijkt van
        // het beleid; die wordt bij de eerstvolgende opslag gecorrigeerd.
        'review_in_policy' => $reviewInPolicy,
        // F7: bewaartermijn meeleveren zodat de UI geen eigen berekening
        // hoeft te dupliceren. Er wordt niets verwijderd; dit is alleen een
        // signaal dat een termijn is verstreken.
        'retention' => wwftRetentionStatus($dossier, wwftRetentionYears($pdo)),
    ];
}