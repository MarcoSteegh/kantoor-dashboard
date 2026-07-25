<?php
/**
 * Standalone Simplicate Sync Script
 *
 * Dit script haalt klantgegevens op uit de Simplicate API.
 * Je kunt het opslaan als JSON-bestand (voor handmatige import) of direct doorsturen naar het dashboard.
 *
 * Modus 1 — JSON export (werkt overal):
 *   php simplicate-sync-remote.php --domain=YOURDOMAIN --key=YOURKEY --secret=YOURSECRET --output=export.json
 *
 * Modus 2 — Direct naar dashboard (dashboard moet bereikbaar zijn):
 *   php simplicate-sync-remote.php --domain=YOURDOMAIN --key=YOURKEY --secret=YOURSECRET --dashboard=https://jouwdomein.nl
 *
 * Opties:
 *   --domain     Het Simplicate subdomein (bijv. "fisc-account" voor fisc-account.simplicate.nl)
 *   --key        De Simplicate API key
 *   --secret     De Simplicate API secret
 *   --output     Pad naar JSON-bestand om data op te slaan (bijv. "export.json")
 *   --dashboard  De URL van het kantoor-dashboard (optioneel i.p.v. --output)
 *   --user       Gebruikersnaam voor het dashboard (alleen bij --dashboard)
 *   --password   Wachtwoord voor het dashboard (alleen bij --dashboard)
 *   --help       Toon deze help
 *
 * Voorbeeld:
 *   php simplicate-sync-remote.php --domain=fisc-account --key=abc123 --secret=xyz789 --output=simplicate-export.json
 */

// Parse command line arguments
$opts = getopt('', ['domain:', 'key:', 'secret:', 'output:', 'dashboard:', 'user:', 'password:', 'help']);

if (isset($opts['help']) || empty($opts['domain']) || empty($opts['key']) || empty($opts['secret'])) {
    echo "Simplicate Sync Script\n";
    echo "======================\n\n";
    echo "Gebruik:\n";
    echo "  php simplicate-sync-remote.php --domain=YOURDOMAIN --key=YOURKEY --secret=YOURSECRET --output=export.json\n";
    echo "  php simplicate-sync-remote.php --domain=YOURDOMAIN --key=YOURKEY --secret=YOURSECRET --dashboard=https://jouwdomein.nl\n\n";
    echo "Opties:\n";
    echo "  --domain      Simplicate subdomein (bijv. fisc-account)\n";
    echo "  --key         Simplicate API key\n";
    echo "  --secret      Simplicate API secret\n";
    echo "  --output      JSON-bestand om data op te slaan\n";
    echo "  --dashboard   URL van het kantoor-dashboard\n";
    echo "  --user        Dashboard gebruikersnaam (alleen bij --dashboard)\n";
    echo "  --password    Dashboard wachtwoord (alleen bij --dashboard)\n";
    echo "  --dry-run     Haal data op maar post niet naar dashboard\n";
    echo "  --help        Toon deze help\n";
    exit(0);
}

$domain = $opts['domain'];
$apiKey = $opts['key'];
$apiSecret = $opts['secret'];
$outputFile = $opts['output'] ?? '';
$dashboardUrl = isset($opts['dashboard']) ? rtrim($opts['dashboard'], '/') : '';
$dashboardUser = $opts['user'] ?? '';
$dashboardPass = $opts['password'] ?? '';

if (empty($outputFile) && empty($dashboardUrl)) {
    echo "Fout: geef --output of --dashboard op.\n";
    exit(1);
}

echo "=== Simplicate Sync ===\n";
echo "Subdomein: $domain\n";
if ($outputFile) echo "Output: $outputFile\n";
if ($dashboardUrl) echo "Dashboard: $dashboardUrl\n";
echo "\n";

// Step 1: Fetch data from Simplicate
echo "[1/3] Data ophalen uit Simplicate...\n";

$baseUrl = "https://$domain.simplicate.nl/api/v2";

function simplicateRequest(string $method, string $endpoint, array $params = [], string $apiKey = '', string $apiSecret = ''): array {
    global $baseUrl;
    $url = $baseUrl . $endpoint;
    if (!empty($params)) {
        $url .= '?' . http_build_query($params);
    }

    // Probeer eerst cURL
    $ch = curl_init();
    $headers = [
        "Authentication-Key: $apiKey",
        "Authentication-Secret: $apiSecret",
        'Accept: application/json',
    ];

    curl_setopt_array($ch, [
        CURLOPT_URL => $url,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
    ]);

    if ($method === 'GET') {
        curl_setopt($ch, CURLOPT_HTTPGET, true);
    }

    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    $errno = curl_errno($ch);
    curl_close($ch);

    // Als cURL faalt door SSL, probeer PHP stream wrapper (gebruikt Windows SChannel)
    if ($response === false && $errno === 35) {
        echo "  [cURL SSL gefaald, probeer PHP streams...]\n";
        return streamRequest($method, $url, $headers);
    }

    if ($response === false) {
        return ['ok' => false, 'error' => "cURL fout ($errno): $error"];
    }

    $data = json_decode($response, true);
    if ($httpCode >= 200 && $httpCode < 300) {
        return ['ok' => true, 'data' => $data, 'http_code' => $httpCode];
    }

    return ['ok' => false, 'error' => "HTTP $httpCode", 'detail' => $data];
}

function streamRequest(string $method, string $url, array $headers): array {
    $opts = [
        'http' => [
            'method' => $method,
            'header' => implode("\r\n", $headers),
            'timeout' => 30,
            'ignore_errors' => true,
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
            'crypto_method' => STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT,
        ],
    ];

    $ctx = stream_context_create($opts);
    $response = @file_get_contents($url, false, $ctx);

    if ($response === false) {
        $lastError = error_get_last();
        return ['ok' => false, 'error' => 'Stream fout: ' . ($lastError['message'] ?? 'Onbekend')];
    }

    // Pak HTTP status uit $http_response_header (wordt automatisch gezet door file_get_contents)
    $httpCode = 0;
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
        $httpCode = (int)$m[1];
    }

    $data = json_decode($response, true);
    if ($httpCode >= 200 && $httpCode < 300) {
        return ['ok' => true, 'data' => $data, 'http_code' => $httpCode];
    }

    return ['ok' => false, 'error' => "HTTP $httpCode", 'detail' => $data];
}

function fetchAllPages(string $endpoint, array $baseParams, string $apiKey, string $apiSecret): array {
    $allData = [];
    $offset = 0;
    $limit = 100;

    while (true) {
        $params = array_merge($baseParams, ['limit' => $limit, 'offset' => $offset, 'sort' => '-updated_at']);
        $result = simplicateRequest('GET', $endpoint, $params, $apiKey, $apiSecret);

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

// Fetch persons
echo "  Personen ophalen...";
$personsResult = fetchAllPages('/crm/person', [
    'select' => 'id,relation_type.,first_name,family_name_prefix,family_name,full_name,date_of_birth,email,phone,address.,relation_number,is_active,updated_at',
], $apiKey, $apiSecret);

if (!$personsResult['ok']) {
    echo " FOUT: " . $personsResult['error'] . "\n";
    exit(1);
}
$persons = $personsResult['data'];
echo " " . count($persons) . " personen gevonden\n";

// Fetch organizations
echo "  Organisaties ophalen...";
$orgsResult = fetchAllPages('/crm/organization', [
    'select' => 'id,name,email,phone,visiting_address.,relation_number,is_active,updated_at',
], $apiKey, $apiSecret);

if (!$orgsResult['ok']) {
    echo " FOUT: " . $orgsResult['error'] . "\n";
    exit(1);
}
$organizations = $orgsResult['data'];
echo " " . count($organizations) . " organisaties gevonden\n";

// Step 2: Transform data
echo "\n[2/3] Data transformeren...\n";

function transformPerson(array $p): array {
    $addr = $p['address'] ?? [];
    $street = $addr['street'] ?? '';
    $houseNumber = $addr['number'] ?? '';
    $addition = $addr['addition'] ?? '';
    $postcode = $addr['postal_code'] ?? '';
    $city = $addr['city'] ?? '';

    return [
        'simplicate_id' => $p['id'] ?? '',
        'name' => $p['full_name'] ?? trim(($p['first_name'] ?? '') . ' ' . ($p['family_name_prefix'] ?? '') . ' ' . ($p['family_name'] ?? '')),
        'first_name' => $p['first_name'] ?? '',
        'last_name_prefix' => $p['family_name_prefix'] ?? '',
        'last_name' => $p['family_name'] ?? '',
        'email' => $p['email'] ?? '',
        'phone' => $p['phone'] ?? '',
        'street' => $street,
        'house_number' => $houseNumber,
        'addition' => $addition,
        'postcode' => $postcode,
        'city' => $city,
        'birthdate' => $p['date_of_birth'] ?? null,
        'is_active' => ($p['is_active'] ?? false) ? 1 : 0,
        'type' => 'person',
    ];
}

function transformOrganization(array $o): array {
    $addr = $o['visiting_address'] ?? [];
    $street = $addr['street'] ?? '';
    $houseNumber = $addr['number'] ?? '';
    $addition = $addr['addition'] ?? '';
    $postcode = $addr['postal_code'] ?? '';
    $city = $addr['city'] ?? '';

    return [
        'simplicate_id' => $o['id'] ?? '',
        'name' => $o['name'] ?? '',
        'first_name' => '',
        'last_name_prefix' => '',
        'last_name' => $o['name'] ?? '',
        'email' => $o['email'] ?? '',
        'phone' => $o['phone'] ?? '',
        'street' => $street,
        'house_number' => $houseNumber,
        'addition' => $addition,
        'postcode' => $postcode,
        'city' => $city,
        'birthdate' => null,
        'is_active' => ($o['is_active'] ?? false) ? 1 : 0,
        'type' => 'organization',
    ];
}

$records = [];
foreach ($persons as $p) {
    $records[] = transformPerson($p);
}
foreach ($organizations as $o) {
    $records[] = transformOrganization($o);
}
echo "  " . count($records) . " records getransformeerd\n";

// Step 3: Output
echo "\n[3/3] " . ($outputFile ? "Opslaan als JSON..." : "Posten naar dashboard...") . "\n";

if ($outputFile) {
    $export = [
        'exported_at' => date('c'),
        'domain' => $domain,
        'total' => count($records),
        'records' => $records,
    ];
    file_put_contents($outputFile, json_encode($export, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    $size = filesize($outputFile);
    echo "  Opgeslagen: $outputFile ($size bytes, " . count($records) . " records)\n";
    echo "\n  Importeren in dashboard:\n";
    echo "  1. Kopieer het bestand naar de kantoor-dashboard map\n";
    echo "  2. Voer uit: php api/import-simplicate-file.php --file=" . basename($outputFile) . "\n";
} else {
    $sessionCookie = '';
    if ($dashboardUser && $dashboardPass) {
        echo "  Inloggen bij dashboard...";
        $loginResult = apiPost("$dashboardUrl/api/auth.php", [
            'username' => $dashboardUser,
            'password' => $dashboardPass,
        ]);
        if (isset($loginResult['Set-Cookie'])) {
            preg_match('/PHPSESSID=([^;]+)/', $loginResult['Set-Cookie'], $m);
            if ($m) $sessionCookie = 'PHPSESSID=' . $m[1];
        }
        echo ($sessionCookie ? " OK\n" : " MISLUKT\n");
    }

    echo "  " . count($records) . " records uploaden...";

    $importResult = apiPost("$dashboardUrl/api/import-simplicate.php", [
        'records' => $records,
    ], $sessionCookie);

    if ($importResult['http_code'] >= 200 && $importResult['http_code'] < 300) {
        $body = $importResult['body'] ?? [];
        echo " OK\n";
        echo "  Aangemaakt: " . ($body['created'] ?? '?') . "\n";
        echo "  Bijgewerkt: " . ($body['updated'] ?? '?') . "\n";
        echo "  Gedeactiveerd: " . ($body['deactivated'] ?? '?') . "\n";
    } else {
        echo " FOUT (HTTP " . $importResult['http_code'] . ")\n";
        echo "  " . json_encode($importResult['body'] ?? []) . "\n";
        exit(1);
    }
}

echo "\n=== Sync voltooid! ===\n";
