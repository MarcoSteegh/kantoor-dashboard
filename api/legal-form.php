<?php
declare(strict_types=1);
// api/legal-form.php — rechtsvorm per klant + type-koppeling voor bulkgeneratie

const LEGAL_FORMS = ['bv', 'nv', 'vof', 'cv', 'maatschap', 'eenmanszaak', 'stichting', 'vereniging', 'cooperatie'];

const LEGAL_FORM_LABELS = [
    'bv' => 'B.V.',
    'nv' => 'N.V.',
    'vof' => 'V.O.F.',
    'cv' => 'C.V.',
    'maatschap' => 'Maatschap',
    'eenmanszaak' => 'Eenmanszaak',
    'stichting' => 'Stichting',
    'vereniging' => 'Vereniging',
    'cooperatie' => 'Coöperatie',
];

/** Welke planningtypes horen standaard bij een rechtsvorm (basis voor bulkgeneratie). */
const LEGAL_FORM_TYPES = [
    'bv' => ['jaarrekening', 'deponering', 'vpb', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'],
    'nv' => ['jaarrekening', 'deponering', 'vpb', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'],
    'cooperatie' => ['jaarrekening', 'vpb', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'],
    'eenmanszaak' => ['ib', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'],
    'vof' => ['ib', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'],
    'cv' => ['ib', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'],
    'maatschap' => ['ib', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'],
    'stichting' => ['jaarrekening'],
    'vereniging' => ['jaarrekening'],
];

/** Leid de rechtsvorm af uit een (organisatie)naam, of null als onbekend. */
function legalFormFromName(string $name): ?string {
    $n = ' ' . mb_strtoupper(trim($name), 'UTF-8') . ' ';
    if (preg_match('/(?:^|\s)B\.?V\.?(?:\s|$)/', $n)) return 'bv';
    if (preg_match('/(?:^|\s)N\.?V\.?(?:\s|$)/', $n)) return 'nv';
    if (preg_match('/(?:^|\s)V\.?O\.?F\.?(?:\s|$)/', $n)) return 'vof';
    if (preg_match('/(?:^|\s)C\.?V\.?(?:\s|$)/', $n)) return 'cv';
    if (str_contains($n, 'MAATSCHAP') || preg_match('/(?:^|\s)MTS\.?(?:\s|$)/', $n)) return 'maatschap';
    if (str_contains($n, 'STICHTING') || preg_match('/(?:^|\s)STG\.?(?:\s|$)/', $n)) return 'stichting';
    if (str_contains($n, 'VERENIGING') || preg_match('/(?:^|\s)VNG\.?(?:\s|$)/', $n)) return 'vereniging';
    if (str_contains($n, 'COÖPERATIE') || str_contains($n, 'COOPERATIE') || preg_match('/(?:^|\s)U\.A\.(?:\s|$)/', $n)) return 'cooperatie';
    return null;
}

/** Normaliseer een rechtsvorm-waarde uit de API ('' of ongeldig → null). */
function normalizeLegalForm(mixed $value): ?string {
    if ($value === null) return null;
    if (is_string($value) && in_array($value, LEGAL_FORMS, true)) return $value;
    return null;
}

/** Nederlands label bij een rechtsvorm. */
function legalFormLabel(string $form): string {
    return LEGAL_FORM_LABELS[$form] ?? $form;
}

/** Van toepassing zijnde planningtypes voor een rechtsvorm (leeg bij onbekend). */
function legalFormTypes(string $form): array {
    return LEGAL_FORM_TYPES[$form] ?? [];
}

/** Welke planningtypes horen standaard bij een particulier (basis voor bulkgeneratie). */
const PERSON_PLANNING_TYPES = ['ib', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4', 'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06','btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12', 'btw_jaar'];
