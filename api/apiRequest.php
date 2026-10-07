<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/log.php';

// Correlation ID voor request tracing (X-Correlation-ID header + request_log)
$correlationId = $_SERVER['HTTP_X_CORRELATION_ID'] ?? bin2hex(random_bytes(16));
$GLOBALS['__correlation_id'] = $correlationId;
header('X-Correlation-ID: ' . $correlationId);

// Request-logging met timing: registreer zo vroeg mogelijk, zodat ook
// vroegtijdige exits (rate limit, CSRF, parse-fout) worden vastgelegd.
$GLOBALS['__request_start'] = microtime(true);
register_shutdown_function('logRequestTiming');

/**
 * Leg de huidige API-request vast in request_log (migratie 028/053), inclusief
 * HTTP-status, duur en correlation_id. Draait als shutdown-handler, dus ook
 * bij vroegtijdige exits; een ontbrekende tabel of DB-probleem breekt de
 * response niet.
 */
function logRequestTiming(): void {
    try {
        $start = $GLOBALS['__request_start'] ?? null;
        if ($start === null) return;
        $durationMs = (int)round((microtime(true) - $start) * 1000);
        $method = mb_substr((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'), 0, 10);
        $endpoint = parse_url((string)($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH);
        if (!is_string($endpoint) || $endpoint === '') $endpoint = '/';
        $status = (int)(http_response_code() ?: 200);
        $userId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
        $correlationId = $GLOBALS['__correlation_id'] ?? null;

        $pdo = db();
        $stmt = $pdo->prepare('INSERT INTO request_log (user_id, method, endpoint, status, duration_ms, correlation_id) VALUES (?, ?, ?, ?, ?, ?)');
        $stmt->execute([$userId, $method, mb_substr($endpoint, 0, 200), $status, $durationMs, $correlationId]);
    } catch (\Throwable $e) {
        // request_log ontbreekt nog (vóór migratie 028/053) of DB niet bereikbaar.
        error_log('Request-logging mislukt: ' . $e->getMessage());
    }
}

/** @return array{ok: true, data?: mixed} */
function ok(mixed $data = null): array {
    return $data !== null ? ['ok' => true, 'data' => $data] : ['ok' => true];
}

/**
 * Foutresponse. De HTTP-status wordt door handleApiRequest() gezet; `status`
 * is een intern veld en komt niet in de JSON-body terecht.
 *
 * @return array{ok: false, error: string, status: int}
 */
function error(string $msg, int $status = 400): array {
    return ['ok' => false, 'error' => $msg, 'status' => $status];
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
    if (isSecureRequest()) {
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

        // HTTP-status afleiden uit de response: een expliciete `status` van de
        // endpoint heeft voorrang, anders wordt elke ok:false een 400. Voordat
        // dit bestond kreeg élke fout HTTP 200, waardoor clients die alleen op
        // de statuscode letten validatiefouten als succes zagen.
        $status = null;
        if (array_key_exists('status', $result)) {
            $status = (int)$result['status'];
            unset($result['status']);
        } elseif ($result['ok'] === false) {
            $status = 400;
        }
        if ($status !== null) {
            http_response_code($status);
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
