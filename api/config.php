<?php
declare(strict_types=1);

function loadEnv(string $path): void {
    if (!file_exists($path)) return;
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) continue;
        $parts = explode('=', $line, 2);
        if (count($parts) !== 2) continue;
        $key = trim($parts[0]);
        $val = trim($parts[1]);
        if ($val === '') continue;
        $GLOBALS['ENV_CACHE'][$key] = $val;
        putenv("$key=$val");
        $_ENV[$key] = $val;
    }
}

function env(string $key, string $default = ''): string {
    if (isset($GLOBALS['ENV_CACHE'][$key])) return $GLOBALS['ENV_CACHE'][$key];
    $val = getenv($key);
    return ($val === false || $val === '') ? $default : $val;
}

// Standaard .env in projectroot; via KANTOOR_ENV_FILE te overrulen (bijv. voor tests).
$envFile = getenv('KANTOOR_ENV_FILE') ?: __DIR__ . '/../.env';
loadEnv($envFile);

define('DB_HOST', env('DB_HOST', '127.0.0.1'));
define('DB_PORT', env('DB_PORT', '3306'));
define('DB_NAME', env('DB_NAME', 'kantoor_dashboard'));
define('DB_USER', env('DB_USER', 'kantoor'));
define('DB_PASS', env('DB_PASS', ''));
define('APP_DEBUG', filter_var(env('APP_DEBUG', 'false'), FILTER_VALIDATE_BOOLEAN));

// Aantal maanden waarna een opgeslagen inlog om wachtwoord-rotatie vraagt.
define('CREDENTIAL_ROTATION_MONTHS', (int)env('CREDENTIAL_ROTATION_MONTHS', '6'));

// Naam van de issuer in de MFA/TOTP-URI (otpauth). Maak deze per omgeving
// verschillend (bijv. "Fisc-Account lokaal" en "Fisc-Account server") zodat
// entries in een authenticator elkaar niet overschrijven.
$mfaIssuer = trim(env('MFA_ISSUER', 'Fisc-Account'));
define('MFA_ISSUER', $mfaIssuer !== '' ? $mfaIssuer : 'Fisc-Account');
unset($mfaIssuer);

if (!APP_DEBUG) {
    error_reporting(0);
    ini_set('display_errors', '0');
}

/**
 * Is de huidige request over een versleutelde verbinding binnengekomen?
 * Handelt ook TLS-terminatie door een reverse proxy af (X-Forwarded-Proto).
 */
function isSecureRequest(): bool {
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    return strtolower(trim((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''))) === 'https';
}
