<?php
declare(strict_types=1);
// api/parse-document.php — Upload en parse PDF/Word/Excel/CSV documenten naar inloggegevens

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/../vendor/autoload.php';

use Smalot\PdfParser\Parser;
use PhpOffice\PhpWord\IOFactory;
use PhpOffice\PhpSpreadsheet\IOFactory as SpreadsheetIOFactory;

handleApiRequest(function ($method, $query, $body) {
    try {
        $user = requireAuth();

        if ($method !== 'POST') {
            return error('Alleen POST wordt ondersteund.');
        }

        // Upload rate limiting
        $uploadErr = checkUploadRateLimit($user['id']);
        if ($uploadErr) {
            http_response_code(429);
            header('Retry-After: 300');
            return error($uploadErr);
        }

        if (empty($_FILES['document'])) {
            return error('Geen bestand geüpload.');
        }

        $file = $_FILES['document'];
        if ($file['error'] !== UPLOAD_ERR_OK) {
            return error('Upload fout: ' . $file['error']);
        }

        $maxSize = 10 * 1024 * 1024; // 10MB
        if ($file['size'] > $maxSize) {
            return error('Bestand te groot (max 10MB).');
        }

        // MIME-type check via finfo (magic bytes, niet alleen extensie)
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mimeType = $finfo->file($file['tmp_name']);
        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));

        $allowedMimes = [
            'pdf'  => 'application/pdf',
            'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'csv'  => 'text/csv',
        ];

        $allowedExts = array_keys($allowedMimes);

        if (!in_array($ext, $allowedExts, true)) {
            return error('Alleen PDF, DOCX, XLSX en CSV worden ondersteund.');
        }

        // MIME-check: sta ook lege/ongewone MIME toe als extensie klopt
        $expectedMime = $allowedMimes[$ext];
        if ($mimeType !== 'application/octet-stream' && $mimeType !== $expectedMime) {
            // Waarschuw maar blokkeer niet — sommige tools produceren alternatieve MIME types
            error_log("MIME mismatch: ext=$ext, expected=$expectedMime, got=$mimeType");
            logAppError("MIME mismatch: ext=$ext, expected=$expectedMime, got=$mimeType", 'parse-document');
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
            foreach ($phpWord->getSections() as $section) {
                foreach ($section->getElements() as $element) {
                    $text .= extractTextFromElement($element);
                }
            }
        } elseif ($ext === 'xlsx') {
            $spreadsheet = SpreadsheetIOFactory::load($file['tmp_name']);
            foreach ($spreadsheet->getAllSheets() as $sheet) {
                foreach ($sheet->getRowIterator() as $row) {
                    foreach ($row->getCellIterator() as $cell) {
                        $val = $cell->getValue();
                        if (is_string($val)) {
                            $text .= $val . "\n";
                        } elseif ($val !== null) {
                            $text .= (string)$val . "\n";
                        }
                    }
                }
            }
        } elseif ($ext === 'csv') {
            $handle = fopen($file['tmp_name'], 'r');
            if ($handle !== false) {
                while (($row = fgetcsv($handle)) !== false) {
                    $text .= implode("\t", $row) . "\n";
                }
                fclose($handle);
            }
        }

        if (trim($text) === '') {
            return ok(['entries' => [], 'raw_text' => '', 'message' => 'Geen tekst gevonden in het document.']);
        }

        $entries = extractCredentials($text);

        logAudit(db(), 'parse', 'document', null, "Document '{$file['name']}' geparsed, " . count($entries) . " entries gevonden", (int)$user['id']);

        return ok([
            'entries' => $entries,
            'raw_text' => $text,
            'total_found' => count($entries),
        ]);
    } catch (\Throwable $e) {
        error_log('Parse document fout: ' . $e->getMessage());
        logAppError('Parse document fout: ' . $e->getMessage(), 'parse-document');
        return error('Kon document niet verwerken. Controleer of het bestand niet beschadigd is.');
    }
});

/**
 * Extraheert mogelijke inloggegevens uit ruwe tekst.
 */
function extractCredentials(string $text): array {
    $entries = [];
    $lines = explode("\n", $text);

    $emailPattern = '/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/';
    $passwordPatterns = [
        '/(?:wachtwoord|password|passwd|pwd|pass)\s*[:=]\s*(.+)/i',
        '/(?:wachtwoord|password|passwd|pwd|pass)\s+(.+)/i',
    ];

    for ($i = 0; $i < count($lines); $i++) {
        $line = trim($lines[$i]);
        if ($line === '') continue;

        if (preg_match($emailPattern, $line, $emailMatch)) {
            $email = $emailMatch[0];
            $siteName = extractSiteFromEmail($email);

            $password = null;
            if (preg_match($passwordPatterns[0], $line, $pwMatch)) {
                $password = trim($pwMatch[1]);
            } elseif (preg_match($passwordPatterns[1], $line, $pwMatch)) {
                $password = trim($pwMatch[1]);
            } else {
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

function extractSiteFromEmail(string $email): string {
    $parts = explode('@', $email);
    if (count($parts) !== 2) return 'Onbekend';
    $domain = $parts[1];
    $domain = preg_replace('/^www\./', '', $domain);
    $name = explode('.', $domain)[0];
    return ucfirst($name);
}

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
