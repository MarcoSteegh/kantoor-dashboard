<?php
declare(strict_types=1);

class ThreeCX {
    private string $serverUrl;
    private string $apiKey;
    private string $extension;

    public function __construct(string $serverUrl, string $apiKey, string $extension) {
        $this->serverUrl = rtrim($serverUrl, '/');
        $this->apiKey = $apiKey;
        $this->extension = $extension;
    }

    /**
     * Maak een uitgaand gesprek via 3CX Call Control API.
     * Belt eerst de extensie van de gebruiker, verbindt daarna met het externe nummer.
     */
    public function makeCall(string $phoneNumber): array {
        $url = $this->serverUrl . '/callcontrol/' . urlencode($this->extension) . '/makecall';

        $payload = json_encode([
            'destination' => $phoneNumber,
        ]);

        $response = $this->request('POST', $url, $payload);
        return $response;
    }

    /**
     * Beëindig een actief gesprek.
     */
    public function hangUp(string $callId): array {
        $url = $this->serverUrl . '/callcontrol/' . urlencode($this->extension) . '/calls/' . urlencode($callId) . '/drop';

        $response = $this->request('POST', $url);
        return $response;
    }

    /**
     * Haal het actieve gesprek op voor deze extensie.
     */
    public function getActiveCalls(): array {
        $url = $this->serverUrl . '/callcontrol/' . urlencode($this->extension) . '/calls';

        $response = $this->request('GET', $url);
        return $response;
    }

    /**
     * Voer een HTTP-request uit naar de 3CX API.
     */
    private function request(string $method, string $url, ?string $body = null): array {
        $ch = curl_init();

        $headers = [
            'Content-Type: application/json',
            'Accept: application/json',
            'Authorization: Bearer ' . $this->apiKey,
        ];

        curl_setopt_array($ch, [
            CURLOPT_URL => $url,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);

        switch ($method) {
            case 'POST':
                curl_setopt($ch, CURLOPT_POST, true);
                if ($body !== null) {
                    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
                }
                break;
            case 'GET':
                curl_setopt($ch, CURLOPT_HTTPGET, true);
                break;
            case 'DELETE':
                curl_setopt($ch, CURLOPT_CUSTOMREQUEST, 'DELETE');
                break;
        }

        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);
        curl_close($ch);

        if ($response === false) {
            return ['ok' => false, 'error' => 'Verbinding met 3CX mislukt: ' . $error];
        }

        $data = json_decode($response, true);

        if ($httpCode >= 200 && $httpCode < 300) {
            return ['ok' => true, 'data' => $data, 'http_code' => $httpCode];
        }

        return [
            'ok' => false,
            'error' => '3CX API fout (HTTP ' . $httpCode . ')',
            'detail' => $data,
            'http_code' => $httpCode,
        ];
    }

    /**
     * Maak ThreeCX instantie vanuit .env configuratie.
     */
    public static function fromEnv(string $extension): self {
        $serverUrl = getenv('THREECX_SERVER_URL') ?: '';
        $apiKey = getenv('THREECX_API_KEY') ?: '';

        if ($serverUrl === '' || $apiKey === '') {
            throw new \RuntimeException('THREECX_SERVER_URL en THREECX_API_KEY moeten ingesteld worden in .env');
        }

        return new self($serverUrl, $apiKey, $extension);
    }
}
