<?php
declare(strict_types=1);
// api/apiRequest.php — veilige, consistente API handler
// Authenticatie ontbreekt bewust — dit is een interne tool zonder externe exposure.

function handleApiRequest(callable $callback) {
    // Zorg dat we JSON-output geven
    header('Content-Type: application/json; charset=utf-8');

    try {
        // Verwerk input
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        $query = $_GET ?? [];
        $body = [];
        $input = file_get_contents('php://input');
        if ($input !== '') {
            try {
                $decoded = json_decode($input, true, 512, JSON_THROW_ON_ERROR);
                $body = $decoded;
            } catch (JsonException $e) {
                // Ongeldige JSON — behou $body als []
            }
        }

        // Roep callback aan
        $result = $callback($method, $query, $body);

        // Zorg dat we een array hebben
        if (!is_array($result)) {
            throw new Exception("Callback moet array retourneren.");
        }

        // Als 'ok' ontbreekt, voeg 'ok: true' toe
        if (!array_key_exists('ok', $result)) {
            $result['ok'] = true;
        }

        // Geef output
        $json = json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            throw new Exception("Fout bij JSON-encoding: " . json_last_error_msg());
        }
        echo $json;

    } catch (JsonException $e) {
        http_response_code(400);
        echo json_encode([
            'ok' => false,
            'error' => 'Fout bij JSON-parsing',
            'details' => $_SERVER['HTTP_HOST'] === 'localhost' ? $e->getMessage() : null
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode([
            'ok' => false,
            'error' => 'Interne fout',
            'details' => $_SERVER['HTTP_HOST'] === 'localhost' ? $e->getMessage() : null
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    }

    exit;
}