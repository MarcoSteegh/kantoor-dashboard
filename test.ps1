param(
    [string]$BaseUrl = "http://localhost/kantoor-dashboard"
)

$passed = 0
$failed = 0

function Test-Endpoint {
    param($Name, $Method, $Url, $Body, $ExpectOk = $true, $ExpectStatus = 200)
    try {
        $params = @{ Method = $Method; Uri = "$BaseUrl$Url"; ContentType = "application/json" }
        if ($Body) { $params.Body = ($Body | ConvertTo-Json -Compress) }
        $res = Invoke-WebRequest @params -UseBasicParsing -ErrorAction Stop
        $data = $res.Content | ConvertFrom-Json
        $statusOk = $res.StatusCode -eq $ExpectStatus
        $dataOk = -not $ExpectOk -or $data.ok -eq $true
        if ($statusOk -and $dataOk) {
            Write-Host "  PASS  $Name" -ForegroundColor Green
            $global:passed++
            return $data
        } else {
            Write-Host "  FAIL  $Name (status=$($res.StatusCode), ok=$($data.ok))" -ForegroundColor Red
            $global:failed++
            return $null
        }
    } catch {
        Write-Host "  FAIL  $Name ($($_.Exception.Message))" -ForegroundColor Red
        $global:failed++
        return $null
    }
}

Write-Host "`n=== Kantoor-Dashboard Smoke Tests ===" -ForegroundColor Cyan
Write-Host "Base URL: $BaseUrl`n" -ForegroundColor Gray

# --- Users ---
Write-Host "[Users]" -ForegroundColor Yellow
$users = Test-Endpoint -Name "GET users" -Method GET -Url "/api/users.php"
$newUser = Test-Endpoint -Name "POST user" -Method POST -Url "/api/users.php" -Body @{ name = "Test Medewerker" }
if ($newUser -and $newUser.ok) {
    $deleteId = ($users.data | Select-Object -Last 1).id
    Test-Endpoint -Name "DELETE user" -Method DELETE -Url "/api/users.php?id=$deleteId"
}

# --- Tasks CRUD ---
Write-Host "[Tasks]" -ForegroundColor Yellow
$tasks = Test-Endpoint -Name "GET tasks" -Method GET -Url "/api/tasks.php"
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
Write-Host "[Edge cases]" -ForegroundColor Yellow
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
} -ExpectOk $false

Test-Endpoint -Name "DELETE task zonder ID" -Method DELETE -Url "/api/tasks.php" -ExpectOk $false

Test-Endpoint -Name "POST user naam te lang" -Method POST -Url "/api/users.php" -Body @{
    name = "X" * 101
} -ExpectOk $false

# --- Summary ---
Write-Host "`n=== Resultaten ===" -ForegroundColor Cyan
$total = $passed + $failed
Write-Host "Geslaagd: $passed/$total"
if ($failed -eq 0) {
    Write-Host "Alle tests geslaagd!" -ForegroundColor Green
} else {
    Write-Host "$failed test(s) mislukt!" -ForegroundColor Red
    exit 1
}
