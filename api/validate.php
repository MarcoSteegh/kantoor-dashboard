<?php
declare(strict_types=1);
// api/validate.php — centrale input-validatie helpers

const VALID_STATUSES = ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'];
const VALID_PRIORITIES = ['Hoog', 'Normaal', 'Laag'];
const VALID_ROLES = ['medewerker', 'beheerder'];
const VALID_DOSSIER_TYPES = ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'];
const VALID_PLANNING_TYPES = ['jaarrekening','deponering','ib','vpb','btw_q1','btw_q2','btw_q3','btw_q4'];
const VALID_PLANNING_STATUSES = ['open','bezig','gereed'];

// Display metadata (shared with frontend)
const PLANNING_TYPE_LABELS = [
    'jaarrekening' => ['code' => 'JRK', 'label' => 'Jaarrekening'],
    'deponering' => ['code' => 'DEP', 'label' => 'Deponering'],
    'ib' => ['code' => 'IB', 'label' => 'Aangifte IB'],
    'vpb' => ['code' => 'VPB', 'label' => 'Aangifte VPB'],
    'btw_q1' => ['code' => 'BTW', 'label' => 'BTW Q1'],
    'btw_q2' => ['code' => 'BTW', 'label' => 'BTW Q2'],
    'btw_q3' => ['code' => 'BTW', 'label' => 'BTW Q3'],
    'btw_q4' => ['code' => 'BTW', 'label' => 'BTW Q4'],
];

const PLANNING_STATUS_LABELS = [
    'open' => ['label' => 'Open', 'class' => 'p-status-open'],
    'bezig' => ['label' => 'Bezig', 'class' => 'p-status-bezig'],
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

function validatePassword(mixed $value, string $name = 'Wachtwoord', int $minLength = 8): ?string {
    if (!is_string($value) || trim($value) === '') {
        return "$name is verplicht.";
    }
    if (strlen($value) < $minLength) {
        return "$name moet minimaal $minLength tekens bevatten.";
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
