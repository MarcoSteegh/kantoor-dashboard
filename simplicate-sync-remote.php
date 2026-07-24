<?php
/**
 * Standalone Simplicate Sync Script
 *
 * Dit script synchroniseert klantgegevens vanuit de Simplicate API naar het kantoor-dashboard.
 * Het kan overal draaien waar PHP 8+ en cURL beschikbaar zijn — het hoeft niet op dezelfde
 * server te staan als het dashboard.
 *
 * Gebruik:
 *   php simplicate-sync-remote.php --domain=YOURDOMAIN --key=YOURKEY --secret=YOURSECRET --dashboard=https://jouwdomein.nl
 *
 * Opties:
 *   --domain     Het Simplicate subdomein (bijv. "fisc-account" voor fisc-account.simplicate.nl)
 *   --key        De Simplicate API key
 *   --secret     De Simplicate API secret
 *   --dashboard  De URL van het kantoor-dashboard (bijv. "https://kantoor.jouwdomein.nl")
 *   --user       Gebruikersnaam voor het dashboard (optioneel, voor authenticatie)
 *   --password   Wachtwoord voor het dashboard (optioneel, voor authenticatie)
 *   --dry-run    Haal data op maar post niet naar het dashboard (alleen testen)
 *   --help       Toon deze help
 *
 * Voorbeeld:
 *   php simplicate-sync-remote.php --domain=fisc-account --key=abc123 --secret=xyz789 --dashboard=https://mijn-dashboard.nl
 */

// Parse command line arguments
$opts = getopt('', ['domain:', 'key:', 'secret:', 'dashboard:', 'user:', 'password:', 'dry-run', 'help']);

if (isset($opts['help']) || empty($opts['domain']) || empty($opts['key']) || empty($opts['secret']) || empty($opts['dashboard'])) {
    echo "Simplicate Sync Script\n";
    echo "======================\n\n";
    echo "Gebruik:\n";
    echo "  php simplicate-sync-remote.php --domain=YOURDOMAIN --key=YOURKEY --secret=YOURSECRET --dashboard=https://jouwdomein.nl\n\n";
    echo "Opties:\n";
    echo "  --domain      Simplicate subdomein (bijv. fisc-account)\n";
    echo "  --key         Simplicate API key\n";
    echo "  --secret      Simplicate API secret\n";
    echo "  --dashboard   URL van het kantoor-dashboard\n";
    echo "  --user        Dashboard gebruikersnaam (optioneel)\n";
    echo "  --password    Dashboard wachtwoord (optioneel)\n";
    echo "  --dry-run     Haal data op maar post niet naar dashboard\n";
    echo "  --help        Toon deze help\n";
    exit(0);
}

$domain = $opts['domain'];
$apiKey = $opts['key'];
$apiSecret = $opts['secret'];
$dashboardUrl = rtrim($opts['dashboard'], '/');
$dryRun = isset($opts['dry-run']);
$dashboardUser = $opts['user'] ?? '';
$dashboardPass = $opts['password'] ?? '';

echo "=== Simplicate Sync ===\n";
echo "Subdomein: $domain\n";
echo "Dashboard: $dashboardUrl\n";
echo "Modus: " . ($dryRun ? 'DRY RUN (geen data wordt gepost)' : 'LIVE') . "\n\n";

// Step 1: Fetch data from Simplicate
echo "[1/3] Data ophalen uit Simplicate...\n";

$baseUrl = "https://$domain.simplicate.nl/api/v2";

function simplicateRequest(string $method, string $endpoint, array $params = [], string $apiKey = '', string $apiSecret = ''): array {
    global $baseUrl;
    $url = $baseUrl . $endpoint;
    if (!empty($params)) {
        $url .= '?' . http_build_query($params);
    }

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

    if ($response === false) {
        return ['ok' => false, 'error' => "cURL fout ($errno): $error"];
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

if ($dryRun) {
    echo "\n[DRY RUN] Data wordt niet gepost naar het dashboard.\n";
    echo "Voorbeeld record:\n";
    echo json_encode($records[0] ?? [], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
    exit(0);
}

// Step 3: Post to dashboard
echo "\n[3/3] Data posten naar dashboard...\n";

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

function apiPost(string $url, array $data, string $cookie = ''): array {
    $ch = curl_init();
    $headers = ['Content-Type: application/json'];
    if ($cookie) $headers[] = "Cookie: $cookie";

    curl_setopt_array($ch, [
        CURLOPT_URL => $url,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 120,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($data),
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_HEADER => true,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);

    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $headerSize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    $headers = substr($response, 0, $headerSize);
    $body = substr($response, $headerSize);
    curl_close($ch);

    return [
        'http_code' => $httpCode,
        'body' => json_decode($body, true),
        'headers' => $headers,
    ];
}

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

echo "\n=== Sync voltooid! ===\n";
