<?php
declare(strict_types=1);

// TOTP (RFC 6238) voor MFA: SHA1, 6 cijfers, 30 seconden periode — compatibel
// met Google Authenticator en Authy. Self-contained (geen config/db-dependency),
// zodat ook scripts (test_totp.php, api-integration.php) de functies kunnen hergebruiken.

/** Decodeer base32 (RFC 4648) naar bytes. Onbekende tekens worden genegeerd. */
function totpBase32Decode(string $base32): string {
    $base32 = strtoupper(preg_replace('/[\s=-]+/', '', $base32) ?? '');
    if ($base32 === '') return '';
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $map = [];
    for ($i = 0; $i < 32; $i++) $map[$alphabet[$i]] = $i;

    $out = '';
    $bits = 0;
    $value = 0;
    for ($i = 0, $len = strlen($base32); $i < $len; $i++) {
        $c = $base32[$i];
        if (!isset($map[$c])) return '';
        $value = ($value << 5) | $map[$c];
        $bits += 5;
        if ($bits >= 8) {
            $out .= chr(($value >> ($bits - 8)) & 0xff);
            $bits -= 8;
        }
    }
    return $out;
}

/** Encodeer bytes naar base32 (RFC 4648, zonder padding). */
function totpBase32Encode(string $data): string {
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $out = '';
    $bits = 0;
    $value = 0;
    for ($i = 0, $len = strlen($data); $i < $len; $i++) {
        $value = ($value << 8) | ord($data[$i]);
        $bits += 8;
        while ($bits >= 5) {
            $out .= $alphabet[($value >> ($bits - 5)) & 0x1f];
            $bits -= 5;
        }
    }
    if ($bits > 0) {
        $out .= $alphabet[($value << (5 - $bits)) & 0x1f];
    }
    return $out;
}

/** Genereer een nieuw TOTP-geheim (default 20 bytes = 160 bits). */
function totpGenerateSecret(int $bytes = 20): string {
    return totpBase32Encode(random_bytes($bytes));
}

/** Bereken de 6-cijferige TOTP-code voor een tellerwaarde (time-slice). */
function totpCode(string $secret, int $counter): string {
    $key = totpBase32Decode($secret);
    if ($key === '') return '';
    $msg = pack('N2', 0, $counter); // 8 bytes big-endian
    $hash = hash_hmac('sha1', $msg, $key, true);
    $offset = ord($hash[19]) & 0x0f;
    $bin = ((ord($hash[$offset]) & 0x7f) << 24)
        | ((ord($hash[$offset + 1]) & 0xff) << 16)
        | ((ord($hash[$offset + 2]) & 0xff) << 8)
        | (ord($hash[$offset + 3]) & 0xff);
    return str_pad((string)($bin % 1000000), 6, '0', STR_PAD_LEFT);
}

/** Huidige TOTP-code voor een geheim (30s periode, tijd in seconden). */
function totpCurrentCode(string $secret, ?int $time = null): string {
    $time ??= time();
    return totpCode($secret, intdiv($time, 30));
}

/**
 * Verifieer een code met ±$window perioden tolerantie (klokdrift).
 * Vergelijkt constant-time (hash_equals).
 */
function totpVerify(string $secret, string $code, int $window = 1): bool {
    $code = preg_replace('/[^0-9]/', '', $code) ?? '';
    if ($code === '' || strlen($code) !== 6) return false;
    $counter = intdiv(time(), 30);
    for ($i = -$window; $i <= $window; $i++) {
        $candidate = totpCode($secret, $counter + $i);
        if ($candidate !== '' && hash_equals($candidate, $code)) return true;
    }
    return false;
}

/** otpauth://-URI voor in de authenticator-app (QR-code). */
function totpUri(string $secret, string $issuer, string $account): string {
    return 'otpauth://totp/' . rawurlencode($issuer) . ':' . rawurlencode($account)
        . '?secret=' . rawurlencode($secret)
        . '&issuer=' . rawurlencode($issuer)
        . '&algorithm=SHA1&digits=6&period=30';
}

/**
 * Onderteken een kortlevend MFA-login-token (userId:expiry:HMAC-SHA256).
 * De sleutel (CREDENTIALS_KEY) wordt door de aanroeper geleverd.
 */
function mfaSignToken(int $userId, string $key, int $ttl = 600): string {
    $exp = time() + $ttl;
    $payload = $userId . ':' . $exp;
    return base64_encode($payload . ':' . hash_hmac('sha256', $payload, $key));
}

/** Verifieer een MFA-login-token; geeft bij succes de userId terug, anders null. */
function mfaVerifyToken(string $token, string $key): ?int {
    $raw = base64_decode($token, true);
    if ($raw === false) return null;
    $parts = explode(':', $raw);
    if (count($parts) !== 3) return null;
    [$userId, $exp, $sig] = $parts;
    if (!is_numeric($userId) || !is_numeric($exp)) return null;
    if ((int)$exp < time()) return null;
    $expected = hash_hmac('sha256', $userId . ':' . $exp, $key);
    if (!hash_equals($expected, $sig)) return null;
    return (int)$userId;
}
