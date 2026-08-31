<?php
declare(strict_types=1);

/**
 * scripts/test_mailer.php — unit-test voor api/mailer.php
 * (SMTP-config lezen, berichtopbouw incl. puntverzachting, bezorgmethode-keuze).
 *
 * Gebruik: php scripts/test_mailer.php
 * Exit-code 0 = geslaagd, 1 = minimaal één test gefaald.
 */

require_once __DIR__ . '/../api/config.php';
require_once __DIR__ . '/../api/mailer.php';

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

echo "== mailerSmtpSettings (default, geen SMTP_HOST in env) ==\n";
$cfg = mailerSmtpSettings();
check('host leeg als niet geconfigureerd', $cfg['host'] === '');
check('port default 587', $cfg['port'] === 587);
check('secure default none', $cfg['secure'] === 'none');
check('from default uit ALERT_EMAIL_FROM of localhost', $cfg['from'] !== '');
check('SMTP niet geconfigureerd zonder host', mailerSmtpConfigured() === false);

echo "== mailerSmtpSettings (ongeldige secure-waarde normaliseren) ==\n";
$GLOBALS['ENV_CACHE']['SMTP_HOST'] = 'smtp.example.com';
$GLOBALS['ENV_CACHE']['SMTP_PORT'] = '465';
$GLOBALS['ENV_CACHE']['SMTP_SECURE'] = 'onzin';
$cfg = mailerSmtpSettings();
check('ongeldige secure wordt none', $cfg['secure'] === 'none');
check('port overgenomen uit env', $cfg['port'] === 465);
check('SMTP geconfigureerd met host', mailerSmtpConfigured() === true);
unset($GLOBALS['ENV_CACHE']['SMTP_HOST'], $GLOBALS['ENV_CACHE']['SMTP_PORT'], $GLOBALS['ENV_CACHE']['SMTP_SECURE']);

echo "== smtpBuildMessage ==\n";
$msg = smtpBuildMessage('info@voorbeeld.nl', 'afz@voorbeeld.nl', 'Onderwerp éé', "Hallo w.ereld.\n.Dit is body\nNormaal\n");
check('bevat From-header', str_starts_with($msg, 'From: afz@voorbeeld.nl'));
check('bevat To-header', str_contains($msg, 'To: info@voorbeeld.nl'));
check('bevat base64-onderwerp', str_contains($msg, 'Subject: =?UTF-8?B?'));
check('bevat content-type header', str_contains($msg, 'Content-Type: text/plain; charset=UTF-8'));
check('body aanwezig', str_contains($msg, 'Hallo w.ereld.'));
check('punt-verzachting op regelbegin', str_contains($msg, "\n..Dit is body"));
check('punt midden-op-de-regel blijft enkel', str_contains($msg, 'w.ereld') && !str_contains($msg, 'w..ereld'));

echo "\nResultaat: " . ($failures === 0 ? 'alle tests geslaagd' : "$failures test(s) gefaald") . "\n";
exit($failures > 0 ? 1 : 0);
