<?php
declare(strict_types=1);

/*
 * WWFT/AMLR-domeinregels, workflow, validatie en normalisatie (services).
 * Geen HTTP- of SQL-verantwoordelijkheid; geladen door api/wwft.php.
 */

/** Normaliseer een dossierrij voor JSON-output (booleans en JSON risk_factors). */
function wwftDecodeDossier(array $row): array {
    $decoded = [];
    foreach ($row as $key => $value) {
        $decoded[$key] = $value;
    }
    $decoded['id'] = (int)$row['id'];
    $decoded['client_id'] = (int)$row['client_id'];
    $decoded['risk_override'] = (int)$row['risk_override'] === 1;
    $decoded['risk_indicators_reviewed'] = (int)($row['risk_indicators_reviewed'] ?? 0) === 1;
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
    if (array_key_exists('cdd_third_party_json', $row)) {
        $decoded['cdd_third_party'] = wwftDecodeThirdPartyCdd($row['cdd_third_party_json']);
        unset($decoded['cdd_third_party_json']);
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
                if (is_object($step)) {
                    $result = $step->result ?? null;
                } elseif (is_array($step)) {
                    $result = $step['result'] ?? null;
                } else {
                    // Een niet-object/array stap (string, null, getal) is geen
                    // gedocumenteerde onderzoek en dus een overtreding.
                    $violations[] = 'Elke onderzoeksstap moet een object of array zijn met een resultaat (SUCCESS/FAILED/PARTIAL).';
                    break;
                }
                if (!in_array($result, ['SUCCESS', 'FAILED', 'PARTIAL'], true)) {
                    $violations[] = 'Onderzoeksstappen moeten een resultaat (SUCCESS/FAILED/PARTIAL) hebben.';
                    break;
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
 * De vastgelegde artikelcatalogus, 1-op-1 met RulesetEngine.config in
 * assets/wwft-ruleset-engine.ts. De server is de enige bron van de artikelen;
 * de client bepaalt niet meer welke vastlegging bij een regime hoort.
 */
function wwftLegalArticles(): array
{
    $article = static function (
        string $id,
        string $regime,
        string $number,
        string $title,
        string $effectiveFrom = '2023-01-01',
    ): array {
        return ['id' => $id, 'regime' => $regime, 'number' => $number, 'title' => $title, 'effective_from' => $effectiveFrom];
    };

    return [
        // AMLR (vanaf 2027-07-10)
        $article('AMLR_ART_19', 'AMLR', 'Art. 19', 'Application of customer due diligence measures', '2027-07-10'),
        $article('AMLR_ART_20', 'AMLR', 'Art. 20', 'Customer due diligence measures', '2027-07-10'),
        $article('AMLR_ART_21', 'AMLR', 'Art. 21', 'Cases where customer due diligence cannot be carried out', '2027-07-10'),
        $article('AMLR_ART_22', 'AMLR', 'Art. 22', 'Identification and verification of the customer, the beneficial owner and the representative', '2027-07-10'),
        $article('AMLR_ART_23', 'AMLR', 'Art. 23', 'Timing of verification', '2027-07-10'),
        $article('AMLR_ART_24', 'AMLR', 'Art. 24', 'Discrepancies in beneficial ownership registers', '2027-07-10'),
        $article('AMLR_ART_25', 'AMLR', 'Art. 25', 'Information on the purpose and intended nature of the business relationship or occasional transaction', '2027-07-10'),
        $article('AMLR_ART_26', 'AMLR', 'Art. 26', 'Ongoing monitoring of the business relationship and monitoring of transactions', '2027-07-10'),
        $article('AMLR_ART_27', 'AMLR', 'Art. 27', 'Temporary measures for customers subject to UN financial sanctions', '2027-07-10'),
        $article('AMLR_ART_33', 'AMLR', 'Art. 33', 'Simplified due diligence', '2027-07-10'),
        $article('AMLR_ART_34', 'AMLR', 'Art. 34', 'Enhanced due diligence', '2027-07-10'),
        $article('AMLR_ART_42', 'AMLR', 'Art. 42', 'Specific provisions regarding politically exposed persons', '2027-07-10'),
        $article('AMLR_ART_51', 'AMLR', 'Art. 51', 'Beneficial ownership transparency - scope and definitions', '2027-07-10'),
        $article('AMLR_ART_52', 'AMLR', 'Art. 52', 'Ownership interest', '2027-07-10'),
        $article('AMLR_ART_53', 'AMLR', 'Art. 53', 'Control', '2027-07-10'),
        $article('AMLR_ART_57', 'AMLR', 'Art. 57', 'Senior managing official', '2027-07-10'),
        $article('AMLR_ART_69', 'AMLR', 'Art. 69', 'Reporting of suspicions', '2027-07-10'),
        // WWFT (tot 2027-07-10)
        $article('WWFT_ART_3', 'WWFT', 'Art. 3', 'CDD verplichting'),
        $article('WWFT_ART_8', 'WWFT', 'Art. 8', 'Onmogelijk CDD uitvoeren'),
    ];
}

function wwftArticleId(string $regime): string
{
    return $regime === 'AMLR' ? 'AMLR-2024.1' : 'WWFT-2023';
}

/**
 * De wettelijke basis afleiden uit de beoordelingsdatum, net als
 * {@see RulesetEngine::createRegulatoryContext()} aan de frontend-kant. Dit is de
 * serverversie van dezelfde afgeleide, zodat de opgeslagen artikelen
 * toetsbaar zijn en niet uit de request hoeven te komen.
 */
function wwftDerivedRegulatoryContext(?string $assessmentDatum): array
{
    $framework = wwftApplicableFramework($assessmentDatum);
    $ruleSet = wwftArticleId($framework);
    $ts = $assessmentDatum === null ? false : strtotime($assessmentDatum);
    $cutoff = strtotime('2027-07-10');

    $applicable = [];
    foreach (wwftLegalArticles() as $article) {
        if ($article['regime'] !== $framework) {
            continue;
        }
        if ($ts !== false && $ts < strtotime($article['effective_from'])) {
            continue;
        }
        $applicable[] = $article['id'];
    }

    return [
        'assessmentDate' => $assessmentDatum,
        'framework' => $framework,
        'applicableRulesetVersion' => $ruleSet,
        'applicableArticles' => $applicable,
    ];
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

function RiskFactorRegistryLabel(): string
{
    return 'Klant of UBO met negatieve berichtgeving (bevestigde Open Source Research-bevinding)';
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

    // Wijze van identificatie (fase 3.2, P2-2): optioneel, maar een overname
    // zonder reden is niet toetsbaar. De risicokoppeling (afstand alleen bij
    // laag/normaal) kent deze pure validator niet; die ligt bij de route, die
    // het dossierrisico erbij kan halen.
    $mode = $person['identificationMode'] ?? null;
    if ($mode !== null && $mode !== '') {
        $modeError = validateInArray($mode, VALID_WWFT_IDENTIFICATION_MODES, 'Wijze van identificatie');
        if ($modeError !== null) {
            $violations[] = $modeError;
        } elseif ($mode === 'taken_over') {
            $reasonError = validateString($person['modeReason'] ?? null, 'Reden van overname', 500);
            if ($reasonError !== null) $violations[] = $reasonError;
        } elseif (isset($person['modeReason']) && $person['modeReason'] !== '') {
            $reasonLength = maxLength($person['modeReason'], 500, 'Reden van overname');
            if ($reasonLength !== null) $violations[] = $reasonLength;
        }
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
 * Valideer derden-CDD (fase 3.1, P2-1): het (deel)onderzoek is uitbesteed of
 * overgenomen, met instelling, datum, motivering en intern verantwoordelijke.
 * Null (of afwezig) betekent: volledig zelf uitgevoerd en is geldig.
 * Retourneert null bij geldige invoer, anders de foutmelding.
 */
function wwftValidateThirdPartyCdd(PDO $pdo, mixed $value): ?string
{
    if ($value === null) return null;
    if (!is_array($value)) return 'Derden-onderzoek moet een object zijn.';
    $checks = [
        validateInArray($value['type'] ?? null, VALID_WWFT_THIRD_PARTY_TYPES, 'Vorm derden-onderzoek'),
        validateString($value['institution'] ?? null, 'Instelling derden-onderzoek', 200),
        validateDateFormat($value['date'] ?? null, 'Y-m-d', 'Datum derden-onderzoek'),
        validateString($value['motivation'] ?? null, 'Motivering derden-onderzoek', 2000),
    ];
    $err = collectErrors($checks);
    if ($err !== null) return $err;
    $responsible = $value['responsibleId'] ?? null;
    if ($responsible === null || $responsible === '') return null;
    return validateExists($pdo, 'users', 'id', $responsible, 'Verantwoordelijke derden-onderzoek');
}

/**
 * Normaliseer derden-CDD uit de database naar het domeintype (of null).
 * Afgeknotte of onbekende vormen worden null: liever opnieuw vastleggen dan
 * een halve verwijzing tonen.
 */
function wwftDecodeThirdPartyCdd(mixed $value): ?array
{
    if ($value === null || $value === '') return null;
    $decoded = is_string($value) ? json_decode($value, true) : $value;
    if (!is_array($decoded)) return null;
    if (!in_array($decoded['type'] ?? null, VALID_WWFT_THIRD_PARTY_TYPES, true)) return null;
    return [
        'type' => $decoded['type'],
        'institution' => (string)($decoded['institution'] ?? ''),
        'date' => (string)($decoded['date'] ?? ''),
        'motivation' => (string)($decoded['motivation'] ?? ''),
        'responsibleId' => isset($decoded['responsibleId']) && $decoded['responsibleId'] !== ''
            ? (int)$decoded['responsibleId']
            : null,
    ];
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

/**
 * Blokkerende maatregel uit de risicofactoren: een hoog-risicoland activeert
 * canoniek THIRD_COUNTRY_MEASURES met senior-goedkeuring, net als een
 * bevestigde PEP-match PEP_ENHANCED_CDD afdwingt. Alleen toevoegen als hij er
 * nog niet is; bestaande maatregelen (ook afgehandelde) blijven onaangetast.
 *
 * @param list<string> $factorCodes
 * @return list<array<string, mixed>>
 */
function wwftDerivedMeasuresFromFactors(array $factorCodes): array
{
    if (!in_array('hoogrisicoland', $factorCodes, true)) {
        return [];
    }

    return [[
        'measureId' => 'THIRD_COUNTRY_MEASURES',
        'type' => 'THIRD_COUNTRY_MEASURES',
        'legalBasis' => 'AMLR Art. 30/31',
        'label' => 'Derde Landen Maatregelen',
        'description' => 'Enhanced CDD voor derde landen met tekortkomingen',
        'blocksCompletion' => true,
        'prohibitsRelationship' => false,
        'requiresSeniorApproval' => true,
        'appliesToProfiles' => ['HIGH'],
        'requiredActions' => [
            'ADDITIONAL_VERIFICATION',
            'SOURCE_OF_FUNDS_VERIFICATION',
            'ENHANCED_MONITORING',
        ],
        'status' => 'PENDING',
    ]];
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
 * Reviewtermijn per risicoklasse (kantoorbeleid, AMLR art. 26 lid 2):
 * hoog risico jaarlijks, normaal risico elke twee jaar, laag risico elke vijf
 * jaar. Een ontbrekende of onbekende risicoklasse valt terug op het korte
 * interval: zolang de risico's niet zijn vastgesteld, blijft het jaarlijkse
 * interval gelden.
 */
function wwftReviewIntervalMonths(?string $riskClass): int
{
    switch (strtolower(trim((string)$riskClass))) {
        case 'laag':
            return 60;
        case 'normaal':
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
