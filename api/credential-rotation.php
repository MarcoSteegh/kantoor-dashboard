<?php
declare(strict_types=1);

/**
 * Berekent wachtwoord-rotatiestatus voor opgeslagen inloggegevens.
 * Zuivere functies: geen database-, session- of requestafhankelijkheid,
 * zodat ze direct testbaar zijn via scripts/test_credential_rotation.php.
 */

/**
 * Leeftijd van het laatste wachtwoord in maanden (afgerond op 1 decimaal).
 * Geeft null als de datum ontbreekt (b.v. legacy-regel zonder waarde).
 */
function credential_password_age_months(?string $passwordChangedAt, ?int $now = null): ?float {
    if ($passwordChangedAt === null || $passwordChangedAt === '') return null;
    $ts = strtotime($passwordChangedAt);
    if ($ts === false) return null;
    $nowTs = $now ?? time();
    $days = max(0, (int)floor(($nowTs - $ts) / 86400));
    return round($days / 30.4375, 1);
}

/**
 * Aan de datum gerekend t/m wanneer de inlog nog 'vers' is (NOW + X maanden).
 */
function credential_rotation_due_at(?string $passwordChangedAt, int $rotationMonths, ?int $now = null): ?string {
    if ($passwordChangedAt === null || $passwordChangedAt === '') return null;
    $ts = strtotime($passwordChangedAt);
    if ($ts === false) return null;
    $nowTs = $now ?? time();
    $dueTs = strtotime("+$rotationMonths months", $ts);
    if ($dueTs === false) return null;
    if ($nowTs < $dueTs) return null;
    return date('Y-m-d', $dueTs);
}

/**
 * Rotatiestatus voor één regel. Invoer: rij uit de credentials-tabel
 * (kolom password_changed_at) plus de drempel in maanden.
 */
function credential_rotation_status(?string $passwordChangedAt, int $rotationMonths, ?int $now = null): array {
    $months = credential_password_age_months($passwordChangedAt, $now);
    $days = null;
    if ($passwordChangedAt !== null && $passwordChangedAt !== '') {
        $ts = strtotime($passwordChangedAt);
        if ($ts !== false) {
            $nowTs = $now ?? time();
            $days = max(0, (int)floor(($nowTs - $ts) / 86400));
        }
    }
    $dueAt = credential_rotation_due_at($passwordChangedAt, $rotationMonths, $now);
    return [
        'password_age_days' => $days,
        'password_age_months' => $months,
        'rotation_due' => $dueAt !== null,
        'rotation_due_at' => $dueAt,
    ];
}
