<?php
declare(strict_types=1);
// scripts/test_credential_rotation.php — unit-tests voor de pure
// rotatie-functies uit api/credential-rotation.php.

require_once __DIR__ . '/../api/credential-rotation.php';

$passed = 0;
$failed = 0;

function check(string $name, bool $cond): void {
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  OK  $name\n";
    } else {
        $failed++;
        echo "FAIL  $name\n";
    }
}

// Referentiepunt: 2026-08-13 12:00:00 UTC
$now = strtotime('2026-08-13 12:00:00 UTC');

check('leeftijd van 6 maanden oud', credential_password_age_months('2026-02-13 12:00:00', $now) === 5.9);
check('leeftijd van ~3 maanden (afgerond 1 decimaal)', abs((credential_password_age_months('2026-05-13 12:00:00', $now) ?? 0) - 3.0) < 0.2);
check('leeftijd van vandaag is 0.0', credential_password_age_months('2026-08-13 12:00:00', $now) === 0.0);
check('leeftijd zonder datum is null', credential_password_age_months(null, $now) === null);
check('leeftijd lege string is null', credential_password_age_months('', $now) === null);
check('leeftijd ongeldige datum is null', credential_password_age_months('geen-datum', $now) === null);

check('rotatie nog niet verschuldigd (5 maanden, drempel 6)', credential_rotation_status('2026-03-13 12:00:00', 6, $now)['rotation_due'] === false);
$due = credential_rotation_status('2025-12-13 12:00:00', 6, $now);
check('rotatie verschuldigd (8 maanden, drempel 6)', $due['rotation_due'] === true);
check('rotation_due_at is de datum dat de drempel overschreden is', $due['rotation_due_at'] === '2026-06-13');
check('password_age_days > 0 bij due', $due['password_age_days'] > 0);
check('password_age_months > 6 bij due', $due['password_age_months'] > 6.0);

$boundary = credential_rotation_status('2026-02-13 12:00:00', 6, strtotime('2026-08-13 12:00:01 UTC'));
check('1 seconde na drempel is due', $boundary['rotation_due'] === true);
check('password_age_days bij drempel', $boundary['password_age_days'] === 181);

check('exact op de dag van drempel is due', credential_rotation_status('2026-02-13 12:00:00', 6, $now)['rotation_due'] === true);

check('drempel 12 maanden: nog niet due op 8 maanden', credential_rotation_status('2025-12-13 12:00:00', 12, $now)['rotation_due'] === false);
$due12 = credential_rotation_status('2024-12-13 12:00:00', 12, $now);
check('drempel 12 maanden: due na 20 maanden', $due12['rotation_due'] === true);
check('rotation_due_at bij drempel 12', $due12['rotation_due_at'] === '2025-12-13');

check('status zonder datum: alles veilig (niet due)', (function () use ($now) {
    $s = credential_rotation_status(null, 6, $now);
    return $s['password_age_days'] === null && $s['password_age_months'] === null && $s['rotation_due'] === false && $s['rotation_due_at'] === null;
})());

echo "\n$passed gehaald, $failed gefaald.\n";
exit($failed === 0 ? 0 : 1);
