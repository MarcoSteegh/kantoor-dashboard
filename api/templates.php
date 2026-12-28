<?php
declare(strict_types=1);

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';

require_once dirname(__DIR__) . '/vendor/autoload.php';

use PhpOffice\PhpWord\IOFactory as WordIOFactory;
use PhpOffice\PhpSpreadsheet\IOFactory as ExcelIOFactory;

const UPLOAD_DIR = __DIR__ . '/../uploads/templates';
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const TEMPLATE_EXTENSIONS = ['docx', 'xlsx'];
const DOCUMENT_EXTENSIONS = ['pdf', 'docx', 'xlsx'];

const TEMPLATE_MIME_TYPES = [
    'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'pdf' => 'application/pdf',
];

function ensureUploadDir(): void {
    if (!is_dir(UPLOAD_DIR)) {
        mkdir(UPLOAD_DIR, 0755, true);
    }
}

function extractTextFromDocx(string $filePath): string {
    $phpWord = WordIOFactory::load($filePath);
    $text = '';
    foreach ($phpWord->getSections() as $section) {
        foreach ($section->getElements() as $element) {
            $text .= collectElementText($element) . ' ';
        }
    }
    return $text;
}

/** Verzamelt tekst uit een element, recursief door containers (bijv. TextRun). */
function collectElementText(object $element): string {
    if (method_exists($element, 'getText')) {
        $content = $element->getText();
        if (is_string($content)) return $content;
    }
    if (method_exists($element, 'getElements')) {
        $out = '';
        foreach ($element->getElements() as $child) {
            $out .= collectElementText($child) . ' ';
        }
        return $out;
    }
    return '';
}

function extractVariables(array $files): array {
    $vars = [];
    $file = $files['template_file'] ?? null;
    if (!$file || $file['error'] !== UPLOAD_ERR_OK) return $vars;

    $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));

    try {
        if ($ext === 'docx') {
            $text = extractTextFromDocx($file['tmp_name']);
            preg_match_all('/\{(\w+)\}/', $text, $m);
            $vars = array_values(array_unique($m[1]));
        } elseif ($ext === 'xlsx') {
            $spreadsheet = ExcelIOFactory::load($file['tmp_name']);
            $text = '';
            foreach ($spreadsheet->getAllSheets() as $sheet) {
                foreach ($sheet->getRowIterator() as $row) {
                    foreach ($row->getCellIterator() as $cell) {
                        $val = $cell->getValue();
                        if (is_string($val)) $text .= $val . ' ';
                    }
                }
            }
            preg_match_all('/\{(\w+)\}/', $text, $m);
            $vars = array_values(array_unique($m[1]));
        }
    } catch (\Throwable $e) {
        error_log('Template variable extraction failed: ' . $e->getMessage());
        logAppError('Template variable extraction failed: ' . $e->getMessage(), 'templates');
    }

    return $vars;
}

function replaceVariablesInDocx(string $filePath, array $vars): string {
    $phpWord = WordIOFactory::load($filePath);
    foreach ($phpWord->getSections() as $section) {
        foreach ($section->getElements() as $element) {
            if (method_exists($element, 'setText') && method_exists($element, 'getText')) {
                $newText = (string) $element->getText();
                foreach ($vars as $key => $value) {
                    $newText = str_replace('{' . $key . '}', $value, $newText);
                }
                $element->setText($newText);
            }
        }
    }
    $tempFile = tempnam(sys_get_temp_dir(), 'tpl_') . '.docx';
    $writer = WordIOFactory::createWriter($phpWord, 'Word2007');
    $writer->save($tempFile);
    return $tempFile;
}

function replaceVariablesInXlsx(string $filePath, array $vars): string {
    $spreadsheet = ExcelIOFactory::load($filePath);
    foreach ($spreadsheet->getAllSheets() as $sheet) {
        foreach ($sheet->getRowIterator() as $row) {
            foreach ($row->getCellIterator() as $cell) {
                $val = $cell->getValue();
                if (is_string($val)) {
                    foreach ($vars as $key => $value) {
                        $val = str_replace('{' . $key . '}', $value, $val);
                    }
                    $cell->setValue($val);
                }
            }
        }
    }
    $tempFile = tempnam(sys_get_temp_dir(), 'tpl_') . '.xlsx';
    $writer = ExcelIOFactory::createWriter($spreadsheet, 'Xlsx');
    $writer->save($tempFile);
    return $tempFile;
}

function isPdfFile(string $filePath): bool {
    if (class_exists('finfo')) {
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        return str_starts_with((string)$finfo->file($filePath), 'application/pdf');
    }
    $head = (string)file_get_contents($filePath, false, null, 0, 5);
    return str_starts_with($head, '%PDF-');
}

function isOfficeDocument(string $filePath, string $ext): bool {
    if (!class_exists('ZipArchive')) {
        return false;
    }
    $zip = new ZipArchive();
    if ($zip->open($filePath) !== true) {
        return false;
    }
    $required = match ($ext) {
        'docx' => 'word/document.xml',
        'xlsx' => 'xl/workbook.xml',
        default => null,
    };
    $ok = $required !== null && $zip->locateName($required) !== false;
    $zip->close();
    return $ok;
}

/** Veilige weergavenaam voor Content-Disposition (geen CR/LF/quotes). */
function templateDownloadName(array $tpl): string {
    $base = preg_replace('/[^A-Za-z0-9._-]+/', '_', $tpl['name']) ?: 'document';
    return $base . '.' . $tpl['file_type'];
}

/**
 * Serveer het opgeslagen bestand. $inline = true alleen toegestaan voor PDF
 * (browser-preview). Voor inline worden X-Frame-Options en CSP versoepeld,
 * zodat de PDF in het preview-iframe van de eigen app mag renderen.
 */
function serveTemplateFile(PDO $pdo, int $id, bool $inline): void {
    $stmt = $pdo->prepare('SELECT * FROM templates WHERE id = ?');
    $stmt->execute([$id]);
    $tpl = $stmt->fetch();
    if (!$tpl) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'Document niet gevonden.']);
        exit;
    }

    $fullPath = dirname(__DIR__) . '/' . $tpl['file_path'];
    if (!file_exists($fullPath)) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'Bestand niet gevonden op server.']);
        exit;
    }

    if ($inline && $tpl['file_type'] !== 'pdf') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Alleen PDF kan inline worden getoond.']);
        exit;
    }

    $mime = TEMPLATE_MIME_TYPES[$tpl['file_type']] ?? 'application/octet-stream';
    header('Content-Type: ' . $mime);
    header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . templateDownloadName($tpl) . '"');
    header('Content-Length: ' . filesize($fullPath));
    if ($inline) {
        header('X-Frame-Options: SAMEORIGIN');
        header("Content-Security-Policy: frame-ancestors 'self'");
    }
    readfile($fullPath);
    exit;
}

handleApiRequest(function ($method, $query, $body) {
    $user = requireAuth();
    $pdo = db();
    ensureUploadDir();

    if ($method === 'GET' && isset($query['id']) && isset($query['action'])) {
        $id = (int)$query['id'];
        $action = $query['action'];
        if ($action === 'view' || $action === 'download') {
            serveTemplateFile($pdo, $id, $action === 'view');
        }
        return error('Ongeldige actie.');
    }

    if ($method === 'GET') {
        $search = $query['search'] ?? '';
        $category = $query['category'] ?? '';
        $type = $query['type'] ?? '';

        $where = [];
        $params = [];
        if ($search !== '') {
            $where[] = 'name LIKE ?';
            $params[] = '%' . $search . '%';
        }
        if ($category !== '') {
            $where[] = 'category = ?';
            $params[] = $category;
        }
        if ($type !== '') {
            $where[] = 'type = ?';
            $params[] = $type;
        }

        $sql = 'SELECT id, name, category, type, file_type, variables, is_pinned, COALESCE(updated_at, created_at) AS updated_at, uploaded_by, created_at FROM templates';
        if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
        $sql .= ' ORDER BY is_pinned DESC, COALESCE(updated_at, created_at) DESC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$row) {
            $row['variables'] = json_decode($row['variables'] ?? '[]', true);
            $row['id'] = (int)$row['id'];
            $row['uploaded_by'] = (int)$row['uploaded_by'];
            $row['is_pinned'] = (bool)$row['is_pinned'];
        }

        $cats = $pdo->query("SELECT DISTINCT category FROM templates ORDER BY category")->fetchAll(PDO::FETCH_COLUMN);

        return ok(['templates' => $rows, 'categories' => $cats]);
    }

    if ($method === 'POST' && isset($_FILES['template_file'])) {
        // Upload rate limiting
        $uploadErr = checkUploadRateLimit($user['id']);
        if ($uploadErr) {
            http_response_code(429);
            header('Retry-After: 300');
            return error($uploadErr);
        }

        $file = $_FILES['template_file'];
        if ($file['error'] !== UPLOAD_ERR_OK) {
            return error('Bestand niet geüpload.');
        }
        if ($file['size'] > MAX_FILE_SIZE) {
            return error('Bestand te groot (max 10MB).');
        }

        $type = (string)($body['type'] ?? 'template');
        if (!in_array($type, ['template', 'document'], true)) {
            return error('Ongeldig type.');
        }
        $allowed = $type === 'template' ? TEMPLATE_EXTENSIONS : DOCUMENT_EXTENSIONS;

        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        if (!in_array($ext, $allowed, true)) {
            return error($type === 'template'
                ? 'Sjablonen ondersteunen alleen .docx en .xlsx.'
                : 'Vaste documenten ondersteunen .pdf, .docx en .xlsx.');
        }
        if ($ext === 'pdf' && !isPdfFile($file['tmp_name'])) {
            return error('Bestand is geen geldige PDF.');
        }
        if (in_array($ext, ['docx', 'xlsx'], true) && !isOfficeDocument($file['tmp_name'], $ext)) {
            return error('Bestand is geen geldig ' . strtoupper($ext) . '-bestand.');
        }

        $name = trim($body['name'] ?? '');
        $category = trim($body['category'] ?? 'overig');
        if ($name === '') $name = pathinfo($file['name'], PATHINFO_FILENAME);

        $vars = $type === 'template' ? extractVariables($_FILES) : [];
        // Unieke naam per upload: time() botste binnen dezelfde seconde en
        // twee namen die naar dezelfde veilige string saniteren konden elkaars
        // bestand overschrijven.
        $safeName = preg_replace('/[^a-zA-Z0-9_-]/', '_', $name) . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
        $destPath = UPLOAD_DIR . '/' . $safeName;

        // Vervangen: bij dezelfde naam het bestaande item overschrijven
        // (audit-log + bijwerkdatum, oud bestand wordt na de DB-update opgeruimd).
        $existingStmt = $pdo->prepare('SELECT id, file_path FROM templates WHERE name = ?');
        $existingStmt->execute([$name]);
        $existing = $existingStmt->fetch();

        if (!move_uploaded_file($file['tmp_name'], $destPath)) {
            return error('Kon bestand niet opslaan.');
        }

        $replaced = false;
        try {
            if ($existing) {
                $stmt = $pdo->prepare('UPDATE templates SET category = ?, file_path = ?, file_type = ?, type = ?, variables = ?, updated_at = NOW() WHERE id = ?');
                $stmt->execute([$category, 'uploads/templates/' . $safeName, $ext, $type, json_encode($vars), $existing['id']]);
                $id = (int)$existing['id'];
                $replaced = true;
            } else {
                $stmt = $pdo->prepare('INSERT INTO templates (name, category, type, file_path, file_type, variables, uploaded_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())');
                $stmt->execute([$name, $category, $type, 'uploads/templates/' . $safeName, $ext, json_encode($vars), $user['id']]);
                $id = (int)$pdo->lastInsertId();
            }
        } catch (\Throwable $e) {
            // DB-operatie mislukt: laat geen weesbestand achter.
            if (file_exists($destPath)) unlink($destPath);
            throw $e;
        }

        recordUploadRequest((int)$user['id'], $type);

        if ($replaced) {
            $oldPath = dirname(__DIR__) . '/' . $existing['file_path'];
            if (file_exists($oldPath)) unlink($oldPath);
            logAudit($pdo, 'template_replace', 'templates', $id, json_encode(['name' => $name, 'type' => $type]), (int)$user['id']);
        } else {
            logAudit($pdo, 'template_upload', 'templates', $id, json_encode(['name' => $name, 'type' => $type]), (int)$user['id']);
        }

        return ok([
            'id' => $id,
            'name' => $name,
            'category' => $category,
            'file_type' => $ext,
            'type' => $type,
            'variables' => $vars,
            'replaced' => $replaced,
        ]);
    }

    if ($method === 'POST' && isset($body['action']) && $body['action'] === 'download') {
        $templateId = (int)($body['template_id'] ?? 0);
        if (!$templateId) return error('Geen sjabloon geselecteerd.');
        serveTemplateFile($pdo, $templateId, false);
    }

    if ($method === 'POST' && isset($body['action']) && $body['action'] === 'pin') {
        $id = (int)($body['template_id'] ?? 0);
        $pinned = !empty($body['pinned']);
        if (!$id) return error('Geen ID opgegeven.');

        // Bestaanscontrole vóór de UPDATE: rowCount() is 0 wanneer is_pinned al
        // gelijk is aan de nieuwe waarde (geen MYSQL_ATTR_FOUND_ROWS).
        $existsStmt = $pdo->prepare('SELECT id FROM templates WHERE id = ?');
        $existsStmt->execute([$id]);
        if (!$existsStmt->fetch()) return error('Document niet gevonden.');

        $stmt = $pdo->prepare('UPDATE templates SET is_pinned = ? WHERE id = ?');
        $stmt->execute([$pinned ? 1 : 0, $id]);

        logAudit($pdo, $pinned ? 'template_pin' : 'template_unpin', 'templates', $id, '', (int)$user['id']);

        return ok(['id' => $id, 'is_pinned' => $pinned]);
    }

    // PUT — naam/categorie bijwerken zonder het bestand opnieuw te uploaden
    if ($method === 'PUT') {
        $id = (int)($query['id'] ?? 0);
        if ($id <= 0) return error('Ongeldig ID.');

        $name = trim($body['name'] ?? '');
        $category = trim($body['category'] ?? '');

        $errors = collectErrors([
            validateString($name, 'Naam', 200),
            validateString($category, 'Categorie', 50),
        ]);
        if ($errors) return error($errors);

        $stmt = $pdo->prepare('SELECT id FROM templates WHERE id = ?');
        $stmt->execute([$id]);
        if (!$stmt->fetch()) return error('Sjabloon niet gevonden.');

        $dupStmt = $pdo->prepare('SELECT id FROM templates WHERE name = ? AND id != ?');
        $dupStmt->execute([$name, $id]);
        if ($dupStmt->fetch()) return error('Er bestaat al een document met deze naam.');

        $updateStmt = $pdo->prepare('UPDATE templates SET name = ?, category = ?, updated_at = NOW() WHERE id = ?');
        $updateStmt->execute([$name, $category, $id]);

        logAudit($pdo, 'template_update', 'templates', $id, json_encode(['name' => $name, 'category' => $category]), (int)$user['id']);

        return ok(['id' => $id, 'name' => $name, 'category' => $category]);
    }

    if ($method === 'DELETE') {
        $id = (int)($query['id'] ?? 0);
        if (!$id) return error('Geen ID opgegeven.');

        $stmt = $pdo->prepare('SELECT * FROM templates WHERE id = ?');
        $stmt->execute([$id]);
        $tpl = $stmt->fetch();
        if (!$tpl) return error('Sjabloon niet gevonden.');

        $stmt = $pdo->prepare('DELETE FROM templates WHERE id = ?');
        $stmt->execute([$id]);

        // Bestand pas na de DB-delete verwijderen: anders blijft een record
        // achter dat naar een verdwenen bestand wijst.
        $fullPath = dirname(__DIR__) . '/' . $tpl['file_path'];
        if (file_exists($fullPath)) unlink($fullPath);

        logAudit($pdo, 'template_delete', 'templates', $id, json_encode(['name' => $tpl['name']]), (int)$user['id']);

        return ok();
    }

    return error('Ongeldige actie.');
}, true);
