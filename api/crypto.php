<?php
declare(strict_types=1);
// api/crypto.php — AES-256-GCM encryptie voor credentials

require_once __DIR__ . '/config.php';

function getCredentialKey(): string {
    $hex = getenv('CREDENTIALS_KEY');
    if ($hex === false || $hex === '') {
        throw new RuntimeException('CREDENTIALS_KEY niet ingesteld in .env');
    }
    $key = hex2bin($hex);
    if ($key === false || strlen($key) !== 32) {
        throw new RuntimeException('CREDENTIALS_KEY moet 64 hex-tekens zijn (32 bytes)');
    }
    return $key;
}

function encryptPassword(string $plaintext): string {
    $key = getCredentialKey();
    $iv = random_bytes(openssl_cipher_iv_length('aes-256-gcm'));
    $tag = '';
    $encrypted = openssl_encrypt($plaintext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
    if ($encrypted === false) {
        throw new RuntimeException('Encryptie mislukt: ' . openssl_error_string());
    }
    return base64_encode($iv . $tag . $encrypted);
}

function decryptPassword(string $encoded): string {
    $key = getCredentialKey();
    $data = base64_decode($encoded, true);
    if ($data === false || strlen($data) < 17) {
        throw new RuntimeException('Ongeldige versleutelde data.');
    }
    $ivLength = openssl_cipher_iv_length('aes-256-gcm');
    $iv = substr($data, 0, $ivLength);
    $tag = substr($data, $ivLength, 16);
    $encrypted = substr($data, $ivLength + 16);
    $decrypted = openssl_decrypt($encrypted, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '');
    if ($decrypted === false) {
        throw new RuntimeException('Decryptie mislukt: ' . openssl_error_string());
    }
    return $decrypted;
}
