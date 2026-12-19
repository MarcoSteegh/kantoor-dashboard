<?php
declare(strict_types=1);

/**
 * scripts/test_totp.php — unit-test voor api/totp.php (RFC 6238).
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
    echo "  [FAIL] $name" . ($detail !== '' ? " — $detail" : '') . "\n";
}

echo "== RFC 6238 testvectoren (SHA1) ==\n";
// Base32 van "12345678901234567890" — officiële RFC 6238 appendix B vectoren.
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

echo "== mfa-token (sign/verify) ==\n";
$key = bin2hex(random_bytes(32));
$token = mfaSignToken(42, $key);
check('token verifieert naar userId', mfaVerifyToken($token, $key) === 42);
check('token met verkeerde sleutel geweigerd', mfaVerifyToken($token, str_repeat('a', 64)) === null);
check('garbage-token geweigerd', mfaVerifyToken('garbage', $key) === null);
check('gebase64-rotte token geweigerd', mfaVerifyToken('!!!', $key) === null);
$expired = mfaSignToken(42, $key, -10);
check('verlopen token geweigerd', mfaVerifyToken($expired, $key) === null);

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);
