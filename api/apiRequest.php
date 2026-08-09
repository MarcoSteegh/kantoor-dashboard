<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/log.php';

/** @return array{ok: true, data?: mixed} */
function ok(mixed $data = null): array {
    return $data !== null ? ['ok' => true, 'data' => $data] : ['ok' => true];
}

/** @return array{ok: false, error: string} */
function error(string $msg): array {
    return ['ok' => false, 'error' => $msg];
}

/** @return array{ok: true, data: array, total: int, page: int, limit: int} */
function paginated(array $data, int $total, int $page, int $limit): array {
    return ['ok' => true, 'data' => $data, 'total' => $total, 'page' => $page, 'limit' => $limit];
}

function handleApiRequest(callable $callback, bool $skipCsrf = false, bool $skipUserRateLimit = false) {
    header('Content-Type: application/json; charset=utf-8');
    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; worker-src blob:; connect-src 'self' http: https: ws: wss:");
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }

    try {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        $query = $_GET;
        $body = [];
        $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
        $isMultipart = str_starts_with($contentType, 'multipart/');
        if ($isMultipart) {
            $body = $_POST;
        } else {
            $input = file_get_contents('php://input');
            if ($input !== '') {
                try {
                    $decoded = json_decode($input, true, 512, JSON_THROW_ON_ERROR);
                    $body = $decoded;
                } catch (JsonException $e) {
                    logAppError('Ongeldige JSON in request body: ' . $e->getMessage(), 'apiRequest');
                    http_response_code(400);
                    echo json_encode(['ok' => false, 'error' => 'Verzoek bevat ongeldige JSON.']);
                    exit;
                }
            }
        }

        // Globale IP rate limiting (ongeacht authenticatie)
        require_once __DIR__ . '/auth.php';
        $clientIp = getClientIp();
        $ipErr = checkIpRateLimit($clientIp);
        if ($ipErr) {
            http_response_code(429);
            header('Retry-After: 60');
            echo json_encode(['ok' => false, 'error' => $ipErr]);
            exit;
        }
        recordIpRequest($clientIp);

        // CSRF-check voor muterende requests (behalve login/logout)
        if (!in_array($method, ['GET', 'HEAD', 'OPTIONS'], true) && !$skipCsrf) {
            requireCsrfToken();
        }

        // Rate limiting op muterende requests
        if (!in_array($method, ['GET', 'HEAD', 'OPTIONS'], true) && !$skipUserRateLimit) {
            $sessionUser = getSessionUser();
            if ($sessionUser) {
                $rateErr = checkApiRateLimit($sessionUser['id']);
                if ($rateErr) {
                    http_response_code(429);
                    header('Retry-After: 60');
                    echo json_encode(['ok' => false, 'error' => $rateErr]);
                    exit;
                }
                recordApiRequest($sessionUser['id']);
            }
        }

        $result = $callback($method, $query, $body);

        if (!is_array($result)) {
            throw new Exception("Callback moet array retourneren.");
        }

        if (!array_key_exists('ok', $result)) {
            $result['ok'] = true;
        }

        $json = json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            throw new Exception("Fout bij JSON-encoding: " . json_last_error_msg());
        }
        echo $json;

    } catch (JsonException $e) {
        logAppError('Fout bij JSON-parsing: ' . $e->getMessage(), 'apiRequest');
        http_response_code(400);
        $details = APP_DEBUG ? $e->getMessage() : null;
        echo json_encode([
            'ok' => false,
            'error' => 'Fout bij JSON-parsing',
            'details' => $details,
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

    } catch (\Throwable $e) {
        logAppError($e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine(), 'apiRequest');
        http_response_code(500);
        $details = APP_DEBUG ? $e->getMessage() : null;
        echo json_encode([
            'ok' => false,
            'error' => 'Interne fout',
            'details' => $details,
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    }

    exit;
}
