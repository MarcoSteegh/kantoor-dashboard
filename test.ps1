param(
    [string]$BaseUrl = "http://localhost/kantoor-dashboard"
    # Voor CI: pas $BaseUrl aan en overschrijf credentials hieronder (regel 52)
)

$passed = 0
$failed = 0
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$csrfToken = $null

function Test-Endpoint {
    param($Name, $Method, $Url, $Body, $ExpectOk = $true, $ExpectStatus = 200)
    try {
        $headers = @{}
        if ($csrfToken -and $Method -in @('POST', 'PUT', 'PATCH', 'DELETE')) {
            $headers['X-CSRF-Token'] = $csrfToken
        }
        $params = @{
            Method = $Method
            Uri = "$BaseUrl$Url"
            ContentType = "application/json"
            WebSession = $session
            UseBasicParsing = $true
            ErrorAction = "Stop"
        }
        if ($headers.Keys.Count) { $params.Headers = $headers }
        if ($Body) { $params.Body = ($Body | ConvertTo-Json -Compress) }
        $res = Invoke-WebRequest @params
        $data = $res.Content | ConvertFrom-Json
        $statusOk = $res.StatusCode -eq $ExpectStatus
        $dataOk = -not $ExpectOk -or $data.ok -eq $true
        if ($statusOk -and $dataOk) {
            Write-Host "  PASS  $Name" -ForegroundColor Green
            $script:passed++
            return $data
        } else {
            Write-Host "  FAIL  $Name (status=$($res.StatusCode), ok=$($data.ok))" -ForegroundColor Red
            $script:failed++
            return $null
        }
    } catch {
        Write-Host "  FAIL  $Name ($($_.Exception.Message))" -ForegroundColor Red
        $script:failed++
        return $null
    }
}

Write-Host "`n=== Kantoor-Dashboard Smoke Tests ===" -ForegroundColor Cyan
Write-Host "Base URL: $BaseUrl`n" -ForegroundColor Gray

# --- Login ---
Write-Host "[Login]" -ForegroundColor Yellow
$login = Test-Endpoint -Name "POST login" -Method POST -Url "/api/login.php" -Body @{ name = "Marco"; password = "Test123456" }
if (-not $login) {
    Write-Host "Kan niet inloggen — testen gestaakt." -ForegroundColor Red
    exit 1
}
$csrfToken = $login.user.csrf_token

# --- Users ---
Write-Host "`n[Users]" -ForegroundColor Yellow
Test-Endpoint -Name "GET users" -Method GET -Url "/api/users.php" | Out-Null
$newUser = Test-Endpoint -Name "POST user" -Method POST -Url "/api/users.php" -Body @{
    name = "Test Medewerker $([DateTime]::Now.Ticks)"
    password = "Test123456"
    role = "medewerker"
}
if ($newUser -and $newUser.ok) {
    $latestUser = (Test-Endpoint -Name "GET users (after POST)" -Method GET -Url "/api/users.php").data | Sort-Object id -Descending | Select-Object -First 1
    if ($latestUser) {
        Test-Endpoint -Name "DELETE user" -Method DELETE -Url "/api/users.php?id=$($latestUser.id)"
    }
}

# --- Tasks CRUD ---
Write-Host "`n[Tasks]" -ForegroundColor Yellow
Test-Endpoint -Name "GET tasks" -Method GET -Url "/api/tasks.php" | Out-Null
$newTask = Test-Endpoint -Name "POST task" -Method POST -Url "/api/tasks.php" -Body @{
    title = "Test taak"
    status = "In voorbereiding"
    deadline = "2026-12-31"
    user_id = "1"
    notes = '[[DOSSIER_META]]{"client":"Test BV","dossierNumber":"TST-001","dossierType":"Advies","priority":"Normaal","progress":0}' + "`nTest notitie"
}
if ($newTask -and $newTask.ok) {
    $taskId = $newTask.data.id
    Test-Endpoint -Name "PUT task" -Method PUT -Url "/api/tasks.php?id=$taskId" -Body @{
        title = "Test taak (bewerkt)"
        status = "Uitvoeren"
    }
    Test-Endpoint -Name "DELETE task" -Method DELETE -Url "/api/tasks.php?id=$taskId"
}

# --- Edge cases ---
Write-Host "`n[Edge cases]" -ForegroundColor Yellow
Test-Endpoint -Name "POST task zonder titel" -Method POST -Url "/api/tasks.php" -Body @{
    deadline = "2026-12-31"
    user_id = "1"
} -ExpectOk $false

Test-Endpoint -Name "POST task ongeldige status" -Method POST -Url "/api/tasks.php" -Body @{
    title = "Test"
    status = "Bestaat niet"
    deadline = "2026-12-31"
} -ExpectOk $false

Test-Endpoint -Name "POST user lege naam" -Method POST -Url "/api/users.php" -Body @{
    name = "   "
    password = "Test123456"
} -ExpectOk $false

Test-Endpoint -Name "DELETE task zonder ID" -Method DELETE -Url "/api/tasks.php" -ExpectOk $false

Test-Endpoint -Name "POST user naam te lang" -Method POST -Url "/api/users.php" -Body @{
    name = "X" * 101
    password = "Test123456"
} -ExpectOk $false

# --- Summary ---
Write-Host "`n=== Resultaten ===" -ForegroundColor Cyan
$total = $script:passed + $script:failed
Write-Host "Geslaagd: $passed/$total"
if ($failed -eq 0) {
    Write-Host "Alle tests geslaagd!" -ForegroundColor Green
} else {
    Write-Host "$failed test(s) mislukt!" -ForegroundColor Red
    exit 1
}
