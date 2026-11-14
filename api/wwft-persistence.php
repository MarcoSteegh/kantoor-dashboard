<?php
declare(strict_types=1);

/*
 * WWFT/AMLR database-toegang (persistence): SQL-queries en
 * databasebewerkingen. Geladen door api/wwft.php.
 */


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

    $insert = $pdo->prepare("INSERT INTO tasks (title, status, deadline, user_id, notes, dossier_id, created_by) VALUES (?, 'In voorbereiding', ?, ?, ?, ?, ?)");
    $insert->execute([
        $title,
        $deadline,
        $assignee,
        'Wijziging: ' . $reason . '. Heronderzoek via Open Source Research is aanbevolen; er is niet automatisch gezocht.',
        $dossierRef,
        $userId,
    ]);
    $taskId = (int)$pdo->lastInsertId();
    logAudit($pdo, 'create', 'task', $taskId, 'Taak "Open Source Research herhalen" aangemaakt (dossier ' . $dossierRef . ')', $userId);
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

function wwftClientName(PDO $pdo, int $clientId): string {
    $stmt = $pdo->prepare("SELECT name FROM clients WHERE id = ?");
    $stmt->execute([$clientId]);
    $name = $stmt->fetchColumn();
    return $name !== false ? (string)$name : "client $clientId";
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
        SELECT person_key, role, full_name, document_valid_until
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

        // Vertegenwoordigers-verplichtstelling bij afronding (P0-2 restant):
        // voor een rechtspersoon of personenvennootschap moet minimaal een
        // vertegenwoordiger zijn geidentificeerd en geverifieerd.
        $legalForm = wwftEffectiveDossierLegalForm($pdo, $dossierId);
        $isNaturalPerson = ($legalForm === '' || $legalForm === 'eenmanszaak');
        if (!$isNaturalPerson) {
            $hasRepresentative = false;
            foreach ($identities as $identity) {
                if (strtoupper((string)($identity['role'] ?? '')) === 'REPRESENTATIVE') {
                    $hasRepresentative = true;
                    break;
                }
            }
            if (!$hasRepresentative) {
                $reasons[] = 'Voor een rechtspersoon of personenvennootschap moet minimaal een vertegenwoordiger zijn geidentificeerd en geverifieerd (Wwft art. 10-13).';
            }
        }
    }

    return $reasons;
}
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
/**
 * Aantal vastgelegde monitoringsignalen voor de snapshot.
 */
function wwftMonitoringSignalsCount(PDO $pdo, int $dossierId): int
{
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM wwft_monitoring_signals WHERE dossier_id = ?");
    $stmt->execute([$dossierId]);
    return (int)$stmt->fetchColumn();
}

/**
 * De laatste stand van de UBO-registercontrole voor de snapshot. Null als er
 * nog geen controle is vastgelegd.
 *
 * @return array<string, mixed>|null
 */
function wwftUboRegisterSnapshot(PDO $pdo, int $dossierId): ?array
{
    $stmt = $pdo->prepare("
        SELECT checked_at, checked_by, method, source, outcome,
               discrepancy_details, reported_to_kvk_at, kvk_reference, notes
        FROM wwft_ubo_register_checks
        WHERE dossier_id = ?
    ");
    $stmt->execute([$dossierId]);
    $row = $stmt->fetch();
    if (!$row) return null;

    return [
        'checked_at' => $row['checked_at'] ?? null,
        'checked_by' => $row['checked_by'] !== null ? (int)$row['checked_by'] : null,
        'method' => $row['method'] ?? null,
        'source' => $row['source'] ?? null,
        'outcome' => $row['outcome'] ?? null,
        'discrepancy_details' => $row['discrepancy_details'] ?? null,
        'reported_to_kvk_at' => $row['reported_to_kvk_at'] ?? null,
        'kvk_reference' => $row['kvk_reference'] ?? null,
        'notes' => $row['notes'] ?? null,
    ];
}

/**
 * Vorm van het cliëntenonderzoek (art. 3/6/8): de risicoklasse beschrijft het
 * risiconiveau, maar de VORM (standaard/vereenvoudigd/verscherpt) met motivering
 * moet expliciet zijn vastgelegd. Vereenvoudigd mag alleen bij laag risico
 * zonder verzwarende factoren; verscherpt is verplicht bij een HIGHER-factor,
 * hoogrisicoland, PEP, sanctie of complexe structuur.
 *
 * @return list<string> leesbare labels van ontbrekende of ongeldige vastlegging
 */
function wwftMissingCddForm(PDO $pdo, int $dossierId): array
{
    $stmt = $pdo->prepare("
        SELECT risk_class, cdd_form, cdd_form_reason
        FROM wwft_dossiers
        WHERE id = ?
    ");
    $stmt->execute([$dossierId]);
    $row = $stmt->fetch() ?: [];
    $form = trim((string)($row['cdd_form'] ?? ''));
    $riskClass = trim((string)($row['risk_class'] ?? ''));
    $reason = trim((string)($row['cdd_form_reason'] ?? ''));

    $factorStmt = $pdo->prepare("
        SELECT code, impact
        FROM wwft_risk_factors
        WHERE dossier_id = ?
    ");
    $factorStmt->execute([$dossierId]);
    $codes = [];
    $hasHigher = false;
    foreach ($factorStmt->fetchAll() as $factor) {
        $codes[] = (string)($factor['code'] ?? '');
        if (($factor['impact'] ?? '') === 'HIGHER') {
            $hasHigher = true;
        }
    }
    $hasHigher = $hasHigher
        || in_array('hoogrisicoland', $codes, true)
        || in_array('pep', $codes, true)
        || in_array('sanctie', $codes, true)
        || in_array('complex', $codes, true);

    if ($form === '') {
        return ['vorm cliëntenonderzoek (standaard/vereenvoudigd/verscherpt met motivering)'];
    }
    if ($reason === '') {
        return ['motivering van de vorm van het cliëntenonderzoek'];
    }
    if ($form === 'vereenvoudigd' && ($riskClass !== 'laag' || $hasHigher)) {
        return ['vereenvoudigd cliëntenonderzoek is alleen toegestaan bij laag risico zonder verzwarende factoren'];
    }
    if ($hasHigher && $form !== 'verscherpt') {
        return ['verscherpt cliëntenonderzoek is verplicht bij een verzwarende factor (hoog-risicoland, PEP, sanctie, complexe structuur of HIGHER-indicator)'];
    }

    return [];
}
/**
 * Welke wettelijke minimumgegevens (art. 33 lid 2) ontbreken voor een
 * rechtspersoon. Alleen van toepassing bij client_category = 'rechtspersoon';
 * een eenmanszaak of particulier heeft geen statutaire naam, handelsnaam of
 * land van statutaire zetel.
 *
 * @return list<string> leesbare labels van ontbrekende gegevens
 */
function wwftMissingEntityData(PDO $pdo, int $dossierId): array
{
    $category = wwftDossierClientCategory($pdo, $dossierId);
    if ($category !== 'rechtspersoon') {
        return [];
    }
    $stmt = $pdo->prepare("
        SELECT statutory_name, trade_name, entity_address_line, entity_postal_code,
               entity_city, entity_country, seat_country, entity_data_source
        FROM wwft_dossiers
        WHERE id = ?
    ");
    $stmt->execute([$dossierId]);
    $row = $stmt->fetch() ?: [];

    $missing = [];
    foreach ([
        'statutory_name' => 'statutaire naam',
        'trade_name' => 'handelsnaam',
        'entity_address_line' => 'vestigingsadres',
        'entity_postal_code' => 'postcode van vestiging',
        'entity_city' => 'plaats van vestiging',
        'entity_country' => 'land van vestiging',
        'seat_country' => 'land van statutaire zetel',
    ] as $column => $label) {
        if (!isset($row[$column]) || trim((string)$row[$column]) === '') {
            $missing[] = $label;
        }
    }
    // De bron van de gegevens hoort bij de vastlegging; zonder bron is de
    // herkomst van de gegevens niet toetsbaar.
    if (!isset($row['entity_data_source']) || trim((string)$row['entity_data_source']) === '') {
        $missing[] = 'bron van de gegevens';
    }

    return $missing;
}

/**
 * Prefill-kandidaten voor Algemene gegevens uit een clients-rij, aangevuld
 * met een live Simplicate-organisatie waar lokaal gaten zijn. Alleen voor
 * organisaties; een eenmanszaak krijgt geen statutaire naam (natuurlijk
 * persoon). Retourneert altijd alle 6 sleutels (waarde of null). De caller
 * vult uitsluitend lege dossiervelden: bestaande invoer wint altijd, zodat
 * de reviewer eindverantwoordelijk blijft.
 *
 * @return array{statutory_name: ?string, trade_name: ?string, entity_address_line: ?string, entity_postal_code: ?string, entity_city: ?string, entity_country: ?string}
 */
function wwftEntityPrefillCandidates(array $client, ?array $liveOrg = null): array
{
    $none = [
        'statutory_name' => null,
        'trade_name' => null,
        'entity_address_line' => null,
        'entity_postal_code' => null,
        'entity_city' => null,
        'entity_country' => null,
    ];
    if (($client['type'] ?? '') !== 'organization') return $none;
    $nonEmpty = static fn($v) => trim((string)($v ?? '')) !== '' ? trim((string)$v) : null;

    $legalForm = $nonEmpty($client['legal_form'] ?? null);
    if ($legalForm === null && $liveOrg !== null) {
        $legalForm = simplicateLegalForm($liveOrg);
    }
    $name = $nonEmpty($client['name'] ?? null);
    if ($name === null && $liveOrg !== null) {
        $name = $nonEmpty($liveOrg['name'] ?? null);
    }
    $candidates = $none;
    if ($legalForm !== 'eenmanszaak') {
        $candidates['statutory_name'] = $name;
    }
    $candidates['trade_name'] = $name;

    $line = composeSimplicateAddressLine($client['street'] ?? null, $client['house_number'] ?? null, $client['addition'] ?? null);
    $liveAddress = $liveOrg !== null ? ($liveOrg['visiting_address'] ?? null) : null;
    if ($line === null && $liveOrg !== null) {
        [$liveStreet, $liveNumber, $liveAddition] = mapSimplicateAddress($liveAddress);
        $line = composeSimplicateAddressLine($liveStreet, $liveNumber, $liveAddition);
    }
    $candidates['entity_address_line'] = $line;

    $candidates['entity_postal_code'] = $nonEmpty($client['postcode'] ?? null);
    $candidates['entity_city'] = $nonEmpty($client['city'] ?? null);
    $candidates['entity_country'] = simplicateCountryName($nonEmpty($client['country'] ?? null));
    if ($liveOrg !== null) {
        if ($candidates['entity_postal_code'] === null || $candidates['entity_city'] === null) {
            [, , , $livePostcode, $liveCity] = mapSimplicateAddress($liveAddress);
            if ($candidates['entity_postal_code'] === null) $candidates['entity_postal_code'] = $nonEmpty($livePostcode);
            if ($candidates['entity_city'] === null) $candidates['entity_city'] = $nonEmpty($liveCity);
        }
        if ($candidates['entity_country'] === null) {
            $candidates['entity_country'] = simplicateCountryName(
                simplicateCountryCode($liveAddress),
                is_array($liveAddress) ? ($liveAddress['country'] ?? null) : null
            );
        }
    }
    return $candidates;
}

/**
 * UBO-registercontrole (art. 4 lid 2, 10c): een rechtspersoon heeft een
 * check-record nodig voordat het dossier kan worden goedgekeurd. Bij een
 * discrepantie is bovendien de terugmelding aan de KvK verplicht, omdat de
 * terugmeldplicht gesanctioneerd is.
 *
 * @return list<string> leesbare labels van ontbrekende vastlegging
 */
function wwftMissingUboRegisterCheck(PDO $pdo, int $dossierId): array
{
    $category = wwftDossierClientCategory($pdo, $dossierId);
    if ($category !== 'rechtspersoon') {
        return [];
    }
    $stmt = $pdo->prepare("
        SELECT outcome, reported_to_kvk_at
        FROM wwft_ubo_register_checks
        WHERE dossier_id = ?
    ");
    $stmt->execute([$dossierId]);
    $row = $stmt->fetch();
    if (!$row) {
        return ['UBO-registercontrole (raadpleging, uittreksel of bevestigingsbrief)'];
    }
    if (($row['outcome'] ?? '') === 'discrepancy'
        && (!isset($row['reported_to_kvk_at']) || trim((string)$row['reported_to_kvk_at']) === '')
    ) {
        return ['terugmelding van de discrepantie aan de KvK'];
    }

    return [];
}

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

    // Wettelijke minimumgegevens (art. 33 lid 2): bij een rechtspersoon moeten de
    // statutaire naam, handelsnaam en het volledige vestigingsadres bekend zijn
    // voordat het dossier kan worden goedgekeurd.
    $missingEntity = wwftMissingEntityData($pdo, $dossierId);
    foreach ($missingEntity as $label) {
        $reasons[] = 'Onvolledige entiteitsgegevens: ' . $label . '.';
    }
    // UBO-registercontrole (art. 4 lid 2, 10c): bij een rechtspersoon moet zijn
    // vastgelegd dát is geraadpleegd, en bij een discrepantie dat is teruggemeld.
    $missingUboRegister = wwftMissingUboRegisterCheck($pdo, $dossierId);
    foreach ($missingUboRegister as $label) {
        $reasons[] = 'UBO-register: ' . $label . '.';
    }
    // Vorm van het cliëntenonderzoek (art. 3/6/8): expliciet vastgelegd met
    // motivering, en verscherpt waar de factoren dat vereisen.
    $missingCddForm = wwftMissingCddForm($pdo, $dossierId);
    foreach ($missingCddForm as $label) {
        $reasons[] = 'Cliëntenonderzoek: ' . $label . '.';
    }

    return $reasons;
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

/** Kantoorbrede bewaartermijn (F7), uit de compliance-instellingen. */
function wwftRetentionYears(PDO $pdo): int
{    $stmt = $pdo->prepare("SELECT setting_value FROM office_compliance_settings WHERE setting_key = 'compliance'");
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

/** Verwijzing naar het vastgestelde bewaarbeleid (fase 2.3); null als leeg. */
function wwftRetentionPolicyReference(PDO $pdo): ?string
{
    $stmt = $pdo->prepare("SELECT setting_value FROM office_compliance_settings WHERE setting_key = 'compliance'");
    $stmt->execute();
    $row = $stmt->fetch();
    if (!$row) return null;
    $settings = json_decode((string)$row['setting_value'], true);
    if (!is_array($settings)) return null;
    $ref = trim((string)($settings['retentionPolicyReference'] ?? ''));
    return $ref === '' ? null : $ref;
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
    $remoteIdentifications = [];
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
    // Identificaties op afstand (fase 3.2, P2-2): alleen toegestaan bij laag
    // of normaal risico. Stijgt het risico daarna naar hoog, dan is dit een
    // signaal voor de reviewer (geen blokkade): de UI toont een hint.
    $remoteStmt = $pdo->prepare("
        SELECT person_key, full_name
        FROM wwft_identity_verifications
        WHERE dossier_id = ? AND identification_mode = 'remote'
        ORDER BY id
    ");
    $remoteStmt->execute([$id]);
    foreach ($remoteStmt->fetchAll() as $row) {
        $remoteIdentifications[] = [
            'person_key' => (string)$row['person_key'],
            'full_name' => (string)$row['full_name'],
        ];
    }
    // Openstaande OSR-bevindingen (te beoordelen/onbeslist) als signaal voor
    // de reviewer (geen blokkade): ongebeoordeeld goedkeuren mag, maar moet
    // zichtbaar zijn. Idem een verstreken heronderzoek-datum.
    $openOsrStmt = $pdo->prepare("
        SELECT id, subject_label, outcome
        FROM wwft_osr_hits
        WHERE dossier_id = ? AND outcome IN ('PENDING', 'INCONCLUSIVE')
        ORDER BY id
    ");
    $openOsrStmt->execute([$id]);
    $openOsrHits = [];
    foreach ($openOsrStmt->fetchAll() as $row) {
        $openOsrHits[] = [
            'id' => (int)$row['id'],
            'subject_label' => (string)$row['subject_label'],
            'outcome' => (string)$row['outcome'],
        ];
    }
    $osrReviewDue = false;
    $osrNextSearch = $pdo->prepare("SELECT next_search_at FROM wwft_open_source_research WHERE dossier_id = ?");
    $osrNextSearch->execute([$id]);
    $nextSearchAt = $osrNextSearch->fetchColumn();
    if ($nextSearchAt !== false && $nextSearchAt !== null && $nextSearchAt !== '') {
        $osrReviewDue = (string)$nextSearchAt < gmdate('Y-m-d');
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
        // Wettelijke minimumgegevens (art. 33 lid 2) meeleveren zodat de UI ze
        // kan tonen zonder de dossierkolommen apart uit te lezen.
        'statutory_name' => ($dossier['statutory_name'] ?? '') !== '' ? (string)$dossier['statutory_name'] : null,
        'trade_name' => ($dossier['trade_name'] ?? '') !== '' ? (string)$dossier['trade_name'] : null,
        'entity_address_line' => ($dossier['entity_address_line'] ?? '') !== '' ? (string)$dossier['entity_address_line'] : null,
        'entity_postal_code' => ($dossier['entity_postal_code'] ?? '') !== '' ? (string)$dossier['entity_postal_code'] : null,
        'entity_city' => ($dossier['entity_city'] ?? '') !== '' ? (string)$dossier['entity_city'] : null,
        'entity_country' => ($dossier['entity_country'] ?? '') !== '' ? (string)$dossier['entity_country'] : null,
        'seat_country' => ($dossier['seat_country'] ?? '') !== '' ? (string)$dossier['seat_country'] : null,
        'entity_data_source' => ($dossier['entity_data_source'] ?? '') !== '' ? (string)$dossier['entity_data_source'] : null,
        'identity_verifications' => $identityVerifications,
        'remote_identifications' => $remoteIdentifications,
        'open_osr_hits' => $openOsrHits,
        'osr_review_due' => $osrReviewDue,
        // UBO-registercontrole (art. 4 lid 2, 10c) meeleveren zodat de UI de
        // stand kan tonen zonder een aparte aanroep. Null als er nog geen
        // controle is vastgelegd.
        'ubo_register' => wwftUboRegisterSnapshot($pdo, $id),
        // Aantal monitoringsignalen meeleveren zodat de UI kan tonen of er
        // activiteit is, zonder de lijst op te halen.
        'monitoring_signals_count' => wwftMonitoringSignalsCount($pdo, $id),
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
