<?php
declare(strict_types=1);
// api/parse-document.php — Upload en parse PDF/Word documenten naar inloggegevens

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

use Smalot\PdfParser\Parser;
use PhpOffice\PhpWord\IOFactory;

handleApiRequest(function ($method, $query, $body) {
    try {
        $user = requireAuth();

        if ($method !== 'POST') {
            return error('Alleen POST wordt ondersteund.');
        }

        if (empty($_FILES['document'])) {
            return error('Geen bestand geüpload.');
        }

        $file = $_FILES['document'];
        if ($file['error'] !== UPLOAD_ERR_OK) {
            return error('Upload fout: ' . $file['error']);
        }

        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        $allowed = ['pdf', 'docx'];
        if (!in_array($ext, $allowed, true)) {
            return error('Alleen PDF en DOCX worden ondersteund.');
        }

        $maxSize = 10 * 1024 * 1024; // 10MB
        if ($file['size'] > $maxSize) {
            return error('Bestand te groot (max 10MB).');
        }

        $text = '';
        if ($ext === 'pdf') {
            $parser = new Parser();
            $pdf = $parser->parseFile($file['tmp_name']);
            $text = $pdf->getText();
        } elseif ($ext === 'docx') {
            if (!extension_loaded('zip')) {
                return error('DOCX parsen vereist de zip-extensie. Neem contact op met de beheerder.');
            }
            $phpWord = IOFactory::load($file['tmp_name']);
            $text = '';
            foreach ($phpWord->getSections() as $section) {
                foreach ($section->getElements() as $element) {
                    $text .= extractTextFromElement($element);
                }
            }
        }

        if (trim($text) === '') {
            return ok(['entries' => [], 'raw_text' => '', 'message' => 'Geen tekst gevonden in het document.']);
        }

        $entries = extractCredentials($text);

        logAudit(db(), 'parse', 'document', null, "Document '{$file['name']}' geparsed, " . count($entries) . " entries gevonden");

        return ok([
            'entries' => $entries,
            'raw_text' => $text,
            'total_found' => count($entries),
        ]);
    } catch (\Throwable $e) {
        error_log('Parse document fout: ' . $e->getMessage());
        return error('Fout bij verwerken document: ' . $e->getMessage());
    }
});

/**
 * Extraheert mogelijke inloggegevens uit ruwe tekst.
 * Zoekt naar patronen: e-mail-adressen + bijbehorende wachtwoorden.
 */
function extractCredentials(string $text): array {
    $entries = [];
    $lines = explode("\n", $text);

    // Patroon 1: E-mail adressen vinden
    $emailPattern = '/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/';
    // Patroon 2: "wachtwoord" of "password" gevolgd door waarde
    $passwordPatterns = [
        '/(?:wachtwoord|password|passwd|pwd|pass)\s*[:=]\s*(.+)/i',
        '/(?:wachtwoord|password|passwd|pwd|pass)\s+(.+)/i',
    ];

    // Methode 1: Zoek e-mailadressen en bijbehorende wachtwoorden
    for ($i = 0; $i < count($lines); $i++) {
        $line = trim($lines[$i]);
        if ($line === '') continue;

        if (preg_match($emailPattern, $line, $emailMatch)) {
            $email = $emailMatch[0];
            $siteName = extractSiteFromEmail($email);

            // Zoek wachtwoord op dezelfde regel of de volgende regels
            $password = null;
            if (preg_match($passwordPatterns[0], $line, $pwMatch)) {
                $password = trim($pwMatch[1]);
            } elseif (preg_match($passwordPatterns[1], $line, $pwMatch)) {
                $password = trim($pwMatch[1]);
            } else {
                // Zoek in de volgende 3 regels
                for ($j = $i + 1; $j < min($i + 4, count($lines)); $j++) {
                    $nextLine = trim($lines[$j]);
                    if (preg_match($passwordPatterns[0], $nextLine, $pwMatch)) {
                        $password = trim($pwMatch[1]);
                        break;
                    }
                    if (preg_match($passwordPatterns[1], $nextLine, $pwMatch)) {
                        $password = trim($pwMatch[1]);
                        break;
                    }
                    // Stop als we een nieuwe e-mail tegenkomen
                    if (preg_match($emailPattern, $nextLine)) break;
                }
            }

            $entries[] = [
                'username' => $email,
                'password' => $password ?: '',
                'site_name' => $siteName,
            ];
        }
    }

    // Methode 2: Zoek "gebruikersnaam: X" patronen zonder e-mail
    if (empty($entries)) {
        $usernamePatterns = [
            '/(?:gebruikersnaam|username|user|login|account)\s*[:=]\s*(.+)/i',
        ];
        for ($i = 0; $i < count($lines); $i++) {
            $line = trim($lines[$i]);
            if ($line === '') continue;

            foreach ($usernamePatterns as $pattern) {
                if (preg_match($pattern, $line, $userMatch)) {
                    $username = trim($userMatch[1]);
                    $password = null;

                    // Zoek wachtwoord
                    for ($j = $i + 1; $j < min($i + 4, count($lines)); $j++) {
                        $nextLine = trim($lines[$j]);
                        if (preg_match($passwordPatterns[0], $nextLine, $pwMatch)) {
                            $password = trim($pwMatch[1]);
                            break;
                        }
                        if (preg_match($passwordPatterns[1], $nextLine, $pwMatch)) {
                            $password = trim($pwMatch[1]);
                            break;
                        }
                    }

                    $entries[] = [
                        'username' => $username,
                        'password' => $password ?: '',
                        'site_name' => 'Onbekend',
                    ];
                    break;
                }
            }
        }
    }

    // Dubbele entries verwijderen op basis van username
    $seen = [];
    $unique = [];
    foreach ($entries as $entry) {
        $key = strtolower($entry['username']);
        if (!isset($seen[$key])) {
            $seen[$key] = true;
            $unique[] = $entry;
        }
    }

    return $unique;
}

/**
 * Haalt een site-naam uit een e-mailadres.
 */
function extractSiteFromEmail(string $email): string {
    $parts = explode('@', $email);
    if (count($parts) !== 2) return 'Onbekend';
    $domain = $parts[1];
    // Verwijder www. prefix
    $domain = preg_replace('/^www\./', '', $domain);
    // Verwijder extensie
    $name = explode('.', $domain)[0];
    // Capitalize
    return ucfirst($name);
}

/**
 * Recursief tekst extraheren uit PhpWord elementen.
 */
function extractTextFromElement($element): string {
    $text = '';
    if (method_exists($element, 'getText')) {
        $t = $element->getText();
        if ($t !== null && $t !== '') {
            $text .= $t . "\n";
        }
    }
    if (method_exists($element, 'getElements')) {
        foreach ($element->getElements() as $child) {
            $text .= extractTextFromElement($child);
        }
    }
    return $text;
}
