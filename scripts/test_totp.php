<?php
declare(strict_types=1);

/**
 * scripts/test_totp.php - unit-test voor api/totp.php (RFC 6238) en MFA-tokens.
 *
 * Gebruik: php scripts/test_totp.php
 * Exit-code 0 = geslaagd, 1 = minimaal één test gefaald.
 * Opgenomen in de validatievolgorde (zie PLAN.md).
 */

require_once __DIR__ . '/../api/totp.php';

$failures = 0;

function check(string $name, bool $condition, string $detail = ''): void {
    global $failures;
    if ($condition) {
        echo "  [OK]   $name\n";
        return;
    }
    $failures++;
    echo "  [FAIL] $name" . ($detail !== '' ? " - $detail" : '') . "\n";
}

echo "== RFC 6238 testvectoren (SHA1) ==\n";
// Base32 van "12345678901234567890" - officiële RFC 6238 appendix B vectoren.
$secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
$vectors = [
    59 => '287082',
    1111111109 => '081804',
    1111111111 => '050471',
    1234567890 => '005924',
    2000000000 => '279037',
    20000000000 => '353130',
];
foreach ($vectors as $time => $expected) {
    $got = totpCode($secret, intdiv($time, 30));
    check("TOTP @ $time = $got", $got === $expected, "kreeg $got, verwacht $expected");
}

echo "== base32 round-trip ==\n";
$data = random_bytes(20);
$enc = totpBase32Encode($data);
check('base32 encode/decode round-trip', totpBase32Decode($enc) === $data);
check('base32 alleen A-Z2-7', preg_match('/^[A-Z2-7]+$/', $enc) === 1);

echo "== totpVerify (window) ==\n";
$now = time();
check('huidige code geldig', totpVerify($secret, totpCurrentCode($secret, $now)));
$prevCode = totpCode($secret, intdiv($now, 30) - 1);
check('vorige periode geaccepteerd (klokdrift)', totpVerify($secret, $prevCode));
check('foute code geweigerd', !totpVerify($secret, '000000'));
check('te korte code geweigerd', !totpVerify($secret, '123'));
check('lege code geweigerd', !totpVerify($secret, ''));

echo "== totpUri ==\n";
$uri = totpUri($secret, 'Fisc-Account lokaal', 'Marco');
check('totpUri begint met otpauth://totp/', str_starts_with($uri, 'otpauth://totp/'), $uri);
check('totpUri codeert issuer-label in pad', str_starts_with($uri, 'otpauth://totp/Fisc-Account%20lokaal:Marco?'), $uri);
check('totpUri bevat issuer-parameter', str_contains($uri, '&issuer=Fisc-Account%20lokaal&'), $uri);
check('totpUri bevat het geheim', str_contains($uri, 'secret=' . $secret . '&'), $uri);

echo "== mfa-token (eenmalig, anti-replay) ==\n";
if (!in_array('sqlite', PDO::getAvailableDrivers(), true)) {
    echo "  [SKIP] pdo_sqlite niet beschikbaar; MFA-token tests overgeslagen.\n";
} else {
$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec('CREATE TABLE mfa_login_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    jti CHAR(32) NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)');

$key = bin2hex(random_bytes(32));
$token = mfaCreateToken($pdo, 42, $key);
check('peek geeft userId terug', mfaPeekToken($pdo, $token, $key) === 42);
check('token verifieert/consumeert naar userId', mfaConsumeToken($pdo, $token, $key) === 42);
check('replay geweigerd (token al gebruikt)', mfaConsumeToken($pdo, $token, $key) === null);
check('peek na consume geweigerd', mfaPeekToken($pdo, $token, $key) === null);

$token2 = mfaCreateToken($pdo, 7, $key);
check('token met verkeerde sleutel geweigerd', mfaConsumeToken($pdo, $token2, str_repeat('a', 64)) === null);
check('originele sleutel werkt nog na verkeerde sleutel', mfaConsumeToken($pdo, $token2, $key) === 7);

check('garbage-token geweigerd', mfaConsumeToken($pdo, 'garbage', $key) === null);
check('gebase64-rotte token geweigerd', mfaConsumeToken($pdo, '!!!', $key) === null);

$expired = mfaCreateToken($pdo, 42, $key, -10);
check('verlopen token geweigerd', mfaConsumeToken($pdo, $expired, $key) === null);
check('verlopen token peek geweigerd', mfaPeekToken($pdo, $expired, $key) === null);

$tampered = base64_encode('1:' . (time() + 600) . ':' . str_repeat('b', 32) . ':' . str_repeat('c', 64));
check('gemanipuleerd token geweigerd', mfaConsumeToken($pdo, $tampered, $key) === null);
}

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);
