<?php
declare(strict_types=1);
// api/validate.php — centrale input-validatie helpers

const VALID_STATUSES = ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'];
const VALID_PRIORITIES = ['Hoog', 'Normaal', 'Laag'];
const VALID_ROLES = ['medewerker', 'beheerder', 'senior_goedkeurder'];
const VALID_DOSSIER_TYPES = ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'];
const VALID_PLANNING_TYPES = [
    'jaarrekening','deponering','ib','vpb',
    'btw_q1','btw_q2','btw_q3','btw_q4',
    'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06',
    'btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12',
    'btw_jaar',
];
const VALID_BTW_REGIMES = ['none','month','quarter','year'];
const VALID_PLANNING_STATUSES = ['open','bezig','concept','wacht','gereed'];

const VALID_WWFT_STATUSES = ['nieuw', 'in_onderzoek', 'goedgekeurd', 'geweigerd', 'verlopen', 'herbeoordeling'];
const VALID_WWFT_RISK_CLASSES = ['laag', 'normaal', 'hoog'];
const VALID_WWFT_CDD_FORMS = ['standaard', 'vereenvoudigd', 'verscherpt'];
const VALID_WWFT_ACCEPTANCE_DECISIONS = ['accepteren', 'accepteren_met_maatregelen', 'weigeren', 'beeindigen'];
const VALID_WWFT_THIRD_PARTY_TYPES = ['outsourcing', 'reliance'];
const VALID_WWFT_CLIENT_INFO_METHODS = ['brief', 'email', 'mondeling', 'anders'];
const VALID_WWFT_STEP_STATUSES = ['open', 'in_progress', 'gereed'];
const VALID_WWFT_FOLDERS = ['P0 - WWFT', 'anders'];
const WWFT_MAX_STEP = 8;

// Verdenkingen (F2). De lijsten mirroren het domeintype in
// assets/wwft-domain.ts; invoer wordt vooraf gecontroleerd zodat een typefout
// niet stilzwijgend wordt opgeslagen.
const VALID_WWFT_SUSPICION_TYPES = ['ML_SUSPICION', 'TF_SUSPICION', 'UNUSUAL_TRANSACTION', 'STRUCTURING', 'OTHER'];
const VALID_WWFT_SUSPICION_STATUSES = ['REPORTED', 'UNDER_REVIEW', 'DISMISSED'];
const VALID_WWFT_SUSPICION_LEGAL_BASES = ['AMLR Art. 69', 'Wwft Art. 16'];
const VALID_WWFT_SUSPICION_TRIGGERS = ['unusual_transaction', 'failed_cdd', 'relationship_ended', 'other'];
const WWFT_MAX_SUSPICION_DESCRIPTION = 10000;
const WWFT_MAX_SUSPICION_REFERENCE = 255;

// Identificatie en verificatie van natuurlijke personen (Wwft art. 10-13).
// De lijsten hieronder zijn de enige toegestane waarden; invoer wordt vooraf gecontroleerd zodat een
// typefout niet stilzwijgend wordt opgeslagen.
const VALID_WWFT_IDENTITY_ROLES = ['CLIENT', 'REPRESENTATIVE', 'UBO', 'CONTACT'];
const VALID_WWFT_IDENTITY_DOCUMENT_TYPES = ['PASSPORT', 'ID_CARD', 'DRIVERS_LICENSE', 'RESIDENCE_PERMIT', 'OTHER'];
const VALID_WWFT_IDENTITY_GENDERS = ['M', 'V', 'OVERIG', 'ONBEKEND'];
const VALID_WWFT_IDENTIFICATION_MODES = ['in_person', 'remote', 'taken_over'];
// Bronformulier en versie die op elke registratie van toepassing zijn. Beide
// zijn server-canoniek: de client kan niet aangeven op grond van welke andere
// versie de identificatie zou zijn vastgelegd.
const WWFT_IDENTITY_SOURCE_FORM = 'P1-02';
const WWFT_IDENTITY_SOURCE_FORM_VERSION = '1 februari 2022';

// Bewaartermijn (F7). De termijn is een kantoorbrede instelling; het overzicht
// toont alleen wanneer de termijn is verstreken. Wissen gebeurt uitsluitend
// via de expliciet bevestigde POST action=retention_purge (fase 2.3).
const WWFT_RETENTION_YEARS_DEFAULT = 5;
const WWFT_RETENTION_YEARS_MIN = 1;
const WWFT_RETENTION_YEARS_MAX = 50;

// Gecontroleerd wissen (fase 2.3, P1-3). Dossiertabellen waarvan de rijen bij
// een purge volledig worden verwijderd. Volgorde is FK-veilig: hits vóór
// onderzoek en nodes/edges vóór structuur, omdat die naar de ouderrij
// verwijzen. UBO-nodes en -edges hangen via structure_id aan de structuur (zie
// de purge in wwft-routes.php); alle overige tabellen hebben dossier_id.
// Het dossier zelf, de verdenkingen (alleen inhoud), de audit trail en het
// purge-logboek blijven bewaard (zie WWFT_PURGE_DOSSIER_COLUMNS).
const WWFT_PURGE_DELETE_TABLES = [
    'wwft_osr_hits',
    'wwft_open_source_research',
    'wwft_ubo_nodes',
    'wwft_ubo_edges',
    'wwft_ubo_structure',
    'wwft_ubo_register_checks',
    'wwft_identity_verifications',
    'wwft_screening_findings',
    'wwft_cdd_failures',
    'wwft_monitoring_signals',
    'wwft_risk_factors',
    'wwft_mandatory_measures',
    'wwft_senior_approvals',
    'wwft_steps',
];
// Dossierkolommen met persoons- of inhoudsgegevens die bij een purge worden
// leeggemaakt (NULL). Enum- en levenscyclusvelden (rechtsvorm, besluitcodes,
// einddata, risicoklasse) zijn compliance-metadata en blijven staan; de
// einddata zijn bovendien de basis voor een nieuwe termijnberekening.
const WWFT_PURGE_DOSSIER_COLUMNS = [
    'kvk_number',
    'statutory_name',
    'trade_name',
    'entity_address_line',
    'entity_postal_code',
    'entity_city',
    'entity_country',
    'seat_country',
    'purpose',
    'conclusion',
    'decision',
    'risk_reason',
    'cdd_form_reason',
    'last_review_reason',
];

// Display metadata (shared with frontend)
const PLANNING_TYPE_LABELS = [
    'jaarrekening' => ['code' => 'JRK', 'label' => 'Jaarrekening'],
    'deponering' => ['code' => 'DEP', 'label' => 'Deponering'],
    'ib' => ['code' => 'IB', 'label' => 'Aangifte IB'],
    'vpb' => ['code' => 'VPB', 'label' => 'Aangifte VPB'],
    'btw_q1' => ['code' => 'BTW Q1', 'label' => 'BTW Q1'],
    'btw_q2' => ['code' => 'BTW Q2', 'label' => 'BTW Q2'],
    'btw_q3' => ['code' => 'BTW Q3', 'label' => 'BTW Q3'],
    'btw_q4' => ['code' => 'BTW Q4', 'label' => 'BTW Q4'],
    'btw_m01' => ['code' => 'BTW jan', 'label' => 'BTW januari'],
    'btw_m02' => ['code' => 'BTW feb', 'label' => 'BTW februari'],
    'btw_m03' => ['code' => 'BTW mrt', 'label' => 'BTW maart'],
    'btw_m04' => ['code' => 'BTW apr', 'label' => 'BTW april'],
    'btw_m05' => ['code' => 'BTW mei', 'label' => 'BTW mei'],
    'btw_m06' => ['code' => 'BTW jun', 'label' => 'BTW juni'],
    'btw_m07' => ['code' => 'BTW jul', 'label' => 'BTW juli'],
    'btw_m08' => ['code' => 'BTW aug', 'label' => 'BTW augustus'],
    'btw_m09' => ['code' => 'BTW sep', 'label' => 'BTW september'],
    'btw_m10' => ['code' => 'BTW okt', 'label' => 'BTW oktober'],
    'btw_m11' => ['code' => 'BTW nov', 'label' => 'BTW november'],
    'btw_m12' => ['code' => 'BTW dec', 'label' => 'BTW december'],
    'btw_jaar' => ['code' => 'BTW jaar', 'label' => 'BTW jaaraangifte'],
];

const PLANNING_STATUS_LABELS = [
    'open' => ['label' => 'Open', 'class' => 'p-status-open'],
    'bezig' => ['label' => 'Bezig', 'class' => 'p-status-bezig'],
    'concept' => ['label' => 'Concept', 'class' => 'p-status-concept'],
    'wacht' => ['label' => 'Wacht op klant', 'class' => 'p-status-wacht'],
    'gereed' => ['label' => 'Gereed', 'class' => 'p-status-gereed'],
];

function validateString(mixed $value, string $name, int $maxLength = 0, bool $required = true): ?string {
    if (!is_string($value) || trim($value) === '') {
        return $required ? "$name is verplicht." : null;
    }
    $trimmed = trim($value);
    if ($maxLength > 0 && mb_strlen($trimmed) > $maxLength) {
        return "$name mag maximaal $maxLength tekens zijn.";
    }
    return null;
}

function validateInt(mixed $value, string $name, bool $required = false): ?string {
    if ($value === null || $value === '' || $value === false) {
        return $required ? "$name is verplicht." : null;
    }
    if (!is_numeric($value) || (int)$value != $value) {
        return "$name moet een geheel getal zijn.";
    }
    return null;
}

function validateInArray(mixed $value, array $allowed, string $name): ?string {
    if (!in_array($value, $allowed, true)) {
        $allowedStr = implode(', ', $allowed);
        return "$name moet een van de volgende waarden zijn: $allowedStr.";
    }
    return null;
}

/** Controleer de lengte van een tekenreeks; null betekent "in orde". */
function maxLength(mixed $value, int $max, string $name): ?string {
    if (!is_string($value)) {
        return "$name moet een tekenreeks zijn.";
    }
    if (mb_strlen($value) > $max) {
        return "$name mag maximaal $max tekens bevatten.";
    }
    return null;
}

function validateDateFormat(mixed $value, string $format = 'Y-m-d', string $name = 'Datum'): ?string {
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        return "$name moet formaat YYYY-MM-DD hebben.";
    }
    $d = DateTime::createFromFormat($format, $value);
    if (!$d || $d->format($format) !== $value) {
        return "$name is geen geldige datum.";
    }
    return null;
}

function validateEmail(mixed $value, string $name = 'E-mail'): ?string {
    if (!is_string($value) || trim($value) === '') return null;
    if (!filter_var(trim($value), FILTER_VALIDATE_EMAIL)) {
        return "$name is geen geldig e-mailadres.";
    }
    return null;
}

/** Validates password strength: min 10 chars, 1 uppercase, 1 digit, not in common list. */
function validatePassword(mixed $value, string $name = 'Wachtwoord', int $minLength = 10): ?string {
    if (!is_string($value) || trim($value) === '') {
        return "$name is verplicht.";
    }
    if (strlen($value) < $minLength) {
        return "$name moet minimaal $minLength tekens bevatten.";
    }
    if (!preg_match('/[A-Z]/', $value)) {
        return "$name moet minimaal één hoofdletter bevatten.";
    }
    if (!preg_match('/[0-9]/', $value)) {
        return "$name moet minimaal één cijfer bevatten.";
    }
    $common = [
        'password1', 'password12', 'password123', 'password1234',
        'wachtwoord1', 'wachtwoord12', 'welkom123', 'welkom1234',
        'admin1234', 'admin12345', 'administrator1',
        'qwerty12345', 'qwerty123456', 'letmein123', 'changeme12',
        'iloveyou12', 'welcome123', 'welcome1234', 'master1234',
        'passw0rd12', 'passw0rd123', 'sunshine12', 'dragon1234',
        'monkey1234', 'abc123456', 'test123456', 'login12345',
        'gebruiker1', 'medewerker1',
    ];
    if (in_array(strtolower($value), $common, true)) {
        return "$name is te voorspelbaar. Kies een uniek wachtwoord.";
    }
    return null;
}

function validateExists(PDO $pdo, string $table, string $column, mixed $value, string $name): ?string {
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM $table WHERE $column = ?");
    $stmt->execute([$value]);
    if ((int)$stmt->fetchColumn() === 0) {
        return "$name bestaat niet.";
    }
    return null;
}

function collectErrors(array $checks): ?string {
    $errors = array_values(array_filter($checks));
    if (empty($errors)) return null;
    return implode(' ', $errors);
}
