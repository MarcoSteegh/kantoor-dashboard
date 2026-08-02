<?php
declare(strict_types=1);

require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/auth.php';

require_once dirname(__DIR__) . '/vendor/autoload.php';

use PhpOffice\PhpWord\IOFactory as WordIOFactory;
use PhpOffice\PhpSpreadsheet\IOFactory as ExcelIOFactory;

const UPLOAD_DIR = __DIR__ . '/../uploads/templates';
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['docx', 'xlsx'];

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
            if (method_exists($element, 'getText')) {
                $content = $element->getText();
                if (is_string($content) && $content !== '') {
                    $text .= $content . ' ';
                }
            }
        }
    }
    return $text;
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

handleApiRequest(function ($method, $query, $body) {
    $user = requireAuth();
    $pdo = db();
    ensureUploadDir();

    if ($method === 'GET') {
        $search = $query['search'] ?? '';
        $category = $query['category'] ?? '';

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

        $sql = 'SELECT id, name, category, file_type, variables, uploaded_by, created_at FROM templates';
        if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
        $sql .= ' ORDER BY created_at DESC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$row) {
            $row['variables'] = json_decode($row['variables'] ?? '[]', true);
            $row['id'] = (int)$row['id'];
            $row['uploaded_by'] = (int)$row['uploaded_by'];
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

        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        if (!in_array($ext, ALLOWED_TYPES, true)) {
            return error('Alleen .docx en .xlsx worden ondersteund.');
        }

        $name = trim($body['name'] ?? '');
        $category = trim($body['category'] ?? 'overig');
        if ($name === '') $name = pathinfo($file['name'], PATHINFO_FILENAME);

        $vars = extractVariables($_FILES);
        $safeName = preg_replace('/[^a-zA-Z0-9_-]/', '_', $name) . '_' . time() . '.' . $ext;
        $destPath = UPLOAD_DIR . '/' . $safeName;

        if (!move_uploaded_file($file['tmp_name'], $destPath)) {
            return error('Kon bestand niet opslaan.');
        }

        $stmt = $pdo->prepare('INSERT INTO templates (name, category, file_path, file_type, variables, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)');
        $stmt->execute([$name, $category, 'uploads/templates/' . $safeName, $ext, json_encode($vars), $user['id']]);

        logAudit($pdo, 'template_upload', 'templates', (int)$pdo->lastInsertId(), json_encode(['name' => $name]), (int)$user['id']);

        return ok([
            'id' => (int)$pdo->lastInsertId(),
            'name' => $name,
            'category' => $category,
            'file_type' => $ext,
            'variables' => $vars,
        ]);
    }

    if ($method === 'POST' && isset($body['action']) && $body['action'] === 'generate') {
        $templateId = (int)($body['template_id'] ?? 0);
        $vars = $body['variables'] ?? [];

        if (!$templateId) return error('Geen sjabloon geselecteerd.');

        $stmt = $pdo->prepare('SELECT * FROM templates WHERE id = ?');
        $stmt->execute([$templateId]);
        $tpl = $stmt->fetch();
        if (!$tpl) return error('Sjabloon niet gevonden.');

        $fullPath = dirname(__DIR__) . '/' . $tpl['file_path'];
        if (!file_exists($fullPath)) return error('Bestand niet gevonden op server.');

        try {
            if ($tpl['file_type'] === 'docx') {
                $tempFile = replaceVariablesInDocx($fullPath, $vars);
                $outName = $tpl['name'] . '_gegenereerd.docx';
                header('Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document');
            } else {
                $tempFile = replaceVariablesInXlsx($fullPath, $vars);
                $outName = $tpl['name'] . '_gegenereerd.xlsx';
                header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            }
            header('Content-Disposition: attachment; filename="' . $outName . '"');
            header('Content-Length: ' . filesize($tempFile));
            readfile($tempFile);
            unlink($tempFile);
            exit;
        } catch (\Throwable $e) {
            return error('Fout bij het genereren: ' . $e->getMessage());
        }
    }

    if ($method === 'DELETE') {
        $id = (int)($query['id'] ?? 0);
        if (!$id) return error('Geen ID opgegeven.');

        $stmt = $pdo->prepare('SELECT * FROM templates WHERE id = ?');
        $stmt->execute([$id]);
        $tpl = $stmt->fetch();
        if (!$tpl) return error('Sjabloon niet gevonden.');

        $fullPath = dirname(__DIR__) . '/' . $tpl['file_path'];
        if (file_exists($fullPath)) unlink($fullPath);

        $stmt = $pdo->prepare('DELETE FROM templates WHERE id = ?');
        $stmt->execute([$id]);

        logAudit($pdo, 'template_delete', 'templates', $id, json_encode(['name' => $tpl['name']]), (int)$user['id']);

        return ok();
    }

    return error('Ongeldige actie.');
}, true);
