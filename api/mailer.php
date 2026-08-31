<?php
declare(strict_types=1);
// api/mailer.php — e-mailverzending zonder externe afhankelijkheid.
// Gebruikt SMTP wanneer geconfigureerd (.env), anders PHP's mail().
// De SMTP-client spreekt alleen de benodigde onderdelen van het protocol
// (EHLO, STARTTLS/SSL, AUTH, MAIL FROM, RCPT TO, DATA), wat voldoende is
// voor de text-mails die dit dashboard verstuurt. Bestaat als apart bestand
// zodat de pure protocol-logica los testbaar is (zie scripts/test_mailer.php).

require_once __DIR__ . '/config.php';

const MAILER_SMTP_TIMEOUT_S = 15;

/**
 * Lees de SMTP-configuratie uit .env.
 *
 * @return array{host:string, port:int, user:string, pass:string, secure:string, from:string}
 *         secure = "none" | "tls" (STARTTLS) | "ssl" (impliciet, poort meestal 465)
 */
function mailerSmtpSettings(): array {
    $host = trim(env('SMTP_HOST'));
    $secure = strtolower(trim(env('SMTP_SECURE', 'none')));
    if (!in_array($secure, ['none', 'tls', 'ssl'], true)) {
        $secure = 'none';
    }
    $from = trim(env('SMTP_FROM', env('ALERT_EMAIL_FROM', 'kantoor-dashboard@localhost')));
    return [
        'host' => $host,
        'port' => (int)env('SMTP_PORT', '587'),
        'user' => trim(env('SMTP_USER')),
        'pass' => env('SMTP_PASS'),
        'secure' => $secure,
        'from' => $from,
    ];
}

/** Is SMTP geconfigureerd? */
function mailerSmtpConfigured(): bool {
    return mailerSmtpSettings()['host'] !== '';
}

/**
 * Schrijf een opdracht en lees SMTP-codes; retourneer (code, restregel).
 * Bij alle returns geldt: index 0 = int code, index 1 = remainder-string.
 *
 * @param resource $conn     Open verbinding
 * @param string    $cmd     Volledige commandoregel (zonder \r\n)
 * @return array{0:int, 1:string}
 */
/**
 * Bouw de DATA-payload voor een SMTP-e-mail (headers + body, UTF-8, base64-onderwerp).
 * Past SMTP-verzachting toe: een regel die met een punt begint krijgt er één extra,
 * opdat de server de transactie niet vroegtijdig beëindigt.
 */
function smtpBuildMessage(string $to, string $from, string $subject, string $body): string {
    $headers = 'From: ' . $from . "\r\n"
        . 'To: ' . $to . "\r\n"
        . 'Subject: =?UTF-8?B?' . base64_encode($subject) . "?=\r\n"
        . 'MIME-Version: 1.0' . "\r\n"
        . 'Content-Type: text/plain; charset=UTF-8' . "\r\n"
        . 'X-Mailer: Kantoor-Dashboard' . "\r\n";
    $safeBody = preg_replace('/^\./m', '..', $body);
    return $headers . "\r\n" . $safeBody;
}

function smtpCommand($conn, string $cmd): array {
    fwrite($conn, $cmd . "\r\n");
    $code = 0;
    $rest = '';
    while (($line = fgets($conn)) !== false) {
        $rest = rtrim($line, "\r\n");
        $code = (int)substr($rest, 0, 3);
        if (strlen($rest) < 4 || $rest[3] === ' ') {
            break;
        }
    }
    return [$code, $rest];
}

/**
 * Verstuur een text-e-mail via SMTP. Retourneert true bij succes.
 *
 * @param array $cfg      Uit mailerSmtpSettings()
 * @param string $to
 * @param string $from    Alleen gebruikt als dataveld; MAIL FROM gebruikt $cfg['from']/verzender
 * @param string $subject
 * @param string $body
 */
function sendEmailViaSmtp(array $cfg, string $to, string $from, string $subject, string $body): bool {
    if ($cfg['host'] === '') {
        return false;
    }
    $errno = 0;
    $errstr = '';
    $scheme = $cfg['secure'] === 'ssl' ? 'ssl://' : '';
    $conn = @stream_socket_client(
        $scheme . $cfg['host'] . ':' . $cfg['port'],
        $errno,
        $errstr,
        MAILER_SMTP_TIMEOUT_S
    );
    if (!is_resource($conn)) {
        return false;
    }
    stream_set_timeout($conn, MAILER_SMTP_TIMEOUT_S);

    $banner = smtpCommand($conn, '');
    if ($banner[0] !== 220) {
        fclose($conn);
        return false;
    }

    $helo = 'EHLO ' . (parse_url('http://' . ($_SERVER['HTTP_HOST'] ?? 'localhost'), PHP_URL_HOST) ?: 'localhost');
    [$code, ] = smtpCommand($conn, $helo);
    if ($code !== 250) {
        fclose($conn);
        return false;
    }

    if ($cfg['secure'] === 'tls') {
        [$code, ] = smtpCommand($conn, 'STARTTLS');
        if ($code !== 220 || !stream_socket_enable_crypto($conn, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
            fclose($conn);
            return false;
        }
        [$code, ] = smtpCommand($conn, $helo);
        if ($code !== 250) {
            fclose($conn);
            return false;
        }
    }

    $hasAuth = $cfg['user'] !== '';
    if ($hasAuth) {
        [$code, ] = smtpCommand($conn, 'AUTH LOGIN');
        if ($code !== 334) {
            fclose($conn);
            return false;
        }
        [$code, ] = smtpCommand($conn, base64_encode($cfg['user']));
        if ($code !== 334) {
            fclose($conn);
            return false;
        }
        [$code, ] = smtpCommand($conn, base64_encode($cfg['pass']));
        if ($code !== 235) {
            fclose($conn);
            return false;
        }
    }

    $sender = $cfg['from'] !== '' ? $cfg['from'] : $from;
    [$code, ] = smtpCommand($conn, 'MAIL FROM:<' . $sender . '>');
    if ($code !== 250) {
        fclose($conn);
        return false;
    }
    [$code, ] = smtpCommand($conn, 'RCPT TO:<' . $to . '>');
    if ($code !== 250) {
        fclose($conn);
        return false;
    }
    [$code, ] = smtpCommand($conn, 'DATA');
    if ($code !== 354) {
        fclose($conn);
        return false;
    }

    $message = smtpBuildMessage($to, $sender, $subject, $body);
    fwrite($conn, $message . "\r\n.\r\n");
    [$code, ] = smtpCommand($conn, '');
    fwrite($conn, "QUIT\r\n");
    fclose($conn);

    return $code === 250;
}

/**
 * Verstuur een e-mail via de beschikbare bezorgmethode:
 * SMTP indien geconfigureerd, anders mail(). Retourneert true bij succes.
 */
function deliverMail(string $to, string $from, string $subject, string $body): bool {
    $cfg = mailerSmtpSettings();
    if ($cfg['host'] !== '') {
        // Bij SMTP wordt de afzender bepaald uit $cfg['from']; val anders terug op mail().
        if (sendEmailViaSmtp($cfg, $to, $from, $subject, $body)) {
            return true;
        }
    }
    $headers = [
        'From: ' . $from,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'X-Mailer: Kantoor-Dashboard',
    ];
    return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers));
}
