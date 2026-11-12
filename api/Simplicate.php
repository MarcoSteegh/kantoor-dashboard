<?php
declare(strict_types=1);

class Simplicate {
    private string $baseUrl;
    private string $apiKey;
    private string $apiSecret;

    public function __construct(string $domain, string $apiKey, string $apiSecret) {
        // Accepteer een subdomein ("mijn-kantoor"), een volledige host op het
        // klassieke platform ("mijn-kantoor.simplicate.nl") of op het nieuwe
        // platform ("mijn-kantoor.simplicate.app").
        $domain = preg_replace('#^https?://#i', '', trim($domain)) ?? '';
        $domain = rtrim($domain, '/');
        $domain = preg_replace('#/api/v\d+$#i', '', $domain) ?? '';
        if (!str_contains($domain, '.')) {
            $domain .= '.simplicate.nl';
        }
        $this->baseUrl = 'https://' . $domain . '/api/v2';
        $this->apiKey = $apiKey;
        $this->apiSecret = $apiSecret;
    }

    /**
     Haal personen op met optionele filtering op updated_at.
     @param string|null $since ISO datetime string voor incrementele sync
     @param int $limit Maximaal aantal records per request (max 100)
     @param int $offset Offset voor paginering
     */
    public function getPersons(?string $since = null, int $limit = 100, int $offset = 0, int $timeout = 30): array {
        $params = [
            'select' => 'id,relation_type.,first_name,family_name_prefix,family_name,full_name,date_of_birth,email,phone,address.,relation_number,is_active,updated_at,relation_manager.',
            'limit' => $limit,
            'offset' => $offset,
            'sort' => '-updated_at',
        ];

        if ($since !== null) {
            $params['q[updated_at][ge]'] = $since;
        }

        return $this->request('GET', '/crm/person', $params, $timeout);
    }

    /**
     Haal organisaties op met optionele filtering op updated_at.
     */
    public function getOrganizations(?string $since = null, int $limit = 100, int $offset = 0): array {
        $params = [
            'select' => 'id,name,email,phone,visiting_address.,relation_number,is_active,updated_at,relation_manager.,coc_code,custom_fields',
            'limit' => $limit,
            'offset' => $offset,
            'sort' => '-updated_at',
        ];

        if ($since !== null) {
            $params['q[updated_at][ge]'] = $since;
        }

        return $this->request('GET', '/crm/organization', $params);
    }

    /**
     Haal één organisatie op met alle attributen (incl. coc_code en custom fields).
     @param string $id Simplicate-id in de vorm "organization:<uuid>"
     */
    public function getOrganizationById(string $id): array {
        return $this->request('GET', '/crm/organization/' . rawurlencode($id));
    }

    /**
     Haal alle personen op over meerdere pagina's.
     */
    public function getAllPersons(?string $since = null): array {
        return $this->fetchAllPages('getPersons', $since);
    }

    /**
     Haal alle organisaties op over meerdere pagina's.
     */
    public function getAllOrganizations(?string $since = null): array {
        return $this->fetchAllPages('getOrganizations', $since);
    }

    /**
     Haal meerdere pagina's op en combineer de resultaten.
     */
    private function fetchAllPages(string $method, ?string $since): array {
        $allData = [];
        $offset = 0;
        $limit = 100;

        while (true) {
            $result = $this->$method($since, $limit, $offset);

            if (!$result['ok']) {
                return $result;
            }

            $data = $result['data']['data'] ?? [];
            $allData = array_merge($allData, $data);

            if (count($data) < $limit) {
                break;
            }

            $offset += $limit;
        }

        return ['ok' => true, 'data' => $allData];
    }

    /**
     Voer een HTTP-request uit naar de Simplicate API.
     */
    private function request(string $method, string $endpoint, array $params = [], int $timeout = 30): array {
        $url = $this->baseUrl . $endpoint;
        if (!empty($params)) {
            $url .= '?' . http_build_query($params);
        }

        $headers = [
            'Authentication-Key: ' . $this->apiKey,
            'Authentication-Secret: ' . $this->apiSecret,
            'Accept: application/json',
            'Content-Type: application/json',
        ];

        $headerStr = implode("\r\n", $headers) . "\r\n";

        $contextOptions = [
            'http' => [
                'method' => $method,
                'header' => $headerStr,
                'timeout' => $timeout,
                'ignore_errors' => true,  // zodat we de HTTP-code kunnen lezen bij fouten
            ],
            'ssl' => [
                'verify_peer' => true,
                'verify_peer_name' => true,
            ],
        ];

        $context = stream_context_create($contextOptions);

        $response = @file_get_contents($url, false, $context);

        if ($response === false) {
            $error = error_get_last()['message'] ?? 'onbekende fout';
            return ['ok' => false, 'error' => 'Verbinding met Simplicate mislukt: ' . $error];
        }

        // Haal HTTP-code uit $http_response_header (gevuld door
        // file_get_contents). Pas ná de foutcontrole gelezen: alleen dan is
        // er een HTTP-response en dus gegarandeerd een header-array.
        $httpCode = 0;
        foreach ($http_response_header as $hdr) {
            if (preg_match('#^HTTP/\d+\.\d+\s+(\d+)#', $hdr, $m)) {
                $httpCode = (int)$m[1];
                break;
            }
        }

        $data = json_decode($response, true);

        if ($httpCode >= 200 && $httpCode < 300) {
            return ['ok' => true, 'data' => $data, 'http_code' => $httpCode];
        }

        $detail = is_array($data) ? $data : trim($response);
        $detailMessage = is_string($detail) && $detail !== ''
            ? ': ' . substr($detail, 0, 500)
            : '';

        return [
            'ok' => false,
            'error' => 'Simplicate API fout (HTTP ' . $httpCode . ')' . $detailMessage,
            'detail' => $detail,
            'http_code' => $httpCode,
        ];
    }

    /**
     Maak Simplicate instantie vanuit .env configuratie.
     */
    public static function fromEnv(): self {
        $domain = env('SIMPLICATE_DOMAIN');
        $apiKey = env('SIMPLICATE_API_KEY');
        $apiSecret = env('SIMPLICATE_API_SECRET');

        if ($domain === '' || $apiKey === '' || $apiSecret === '') {
            throw new \RuntimeException('SIMPLICATE_DOMAIN, SIMPLICATE_API_KEY en SIMPLICATE_API_SECRET moeten ingesteld worden in .env');
        }

        return new self($domain, $apiKey, $apiSecret);
    }
}
