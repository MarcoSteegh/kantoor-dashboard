#!/usr/bin/env pwsh
# .SYNOPSIS
#   Test of de meest recente backup hersteld kan worden en legt het resultaat
#   vast in restore-test.json (zichtbaar in het Status-scherm).
#   Aanroepen via: pwsh scripts\test_restore.ps1
# .PARAMETER BackupFile
#     Pad naar een specifiek backup .zip bestand. Default: meest recente in de backup-map
# .PARAMETER BackupDir
#     Map met backups. Default: buiten de webroot (zelfde locatie als backup.ps1)
# .PARAMETER Schedule
#     Maakt een wekelijkse Windows Task Scheduler taak (zondag 06:00)
# .PARAMETER KeepTestDb
#   Zet deze flag om de testdatabase te behouden na de test

param(
    [string]$BackupFile,
    [string]$BackupDir,
    [switch]$Schedule,
    [switch]$KeepTestDb
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path $PSCommandPath -Parent
$projectDir = Split-Path $scriptDir -Parent

if ($Schedule) {
    $taskName = 'KantoorDashboard_RestoreTest'
    $action = New-ScheduledTaskAction -Execute 'pwsh' -Argument "-File `"$PSCommandPath`""
    $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '06:00'
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopOnIdleEnd
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force
    Write-Output "Taak '$taskName' aangemaakt. Draait wekelijks op zondag om 06:00."
    exit 0
}

# Lees .env
$envFile = Join-Path $projectDir '.env'
if (-not (Test-Path $envFile)) {
    Write-Error ".env niet gevonden op $envFile"
    exit 1
}

$envVars = @{}
Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith('#')) {
        $parts = $line.Split('=', 2)
        if ($parts.Count -eq 2) {
            $envVars[$parts[0].Trim()] = $parts[1].Trim()
        }
    }
}

$hostname = $envVars['DB_HOST']
$port     = $envVars['DB_PORT']
$database = $envVars['DB_NAME']
$user     = $envVars['DB_USER']
$pass     = $envVars['DB_PASS']

if (-not $database) { Write-Error "DB_NAME niet gevonden in .env"; exit 1 }

if (-not $BackupDir) {
    $BackupDir = Join-Path (Split-Path (Split-Path $projectDir -Parent) -Parent) 'backups'
}

$restoreResult = @{ ok = $false; last_run = (Get-Date).ToString('o'); backup = $null; detail = 'niet uitgevoerd' }

try {
    # Vind backup bestand
    if (-not $BackupFile) {
        if (-not (Test-Path $BackupDir)) {
            throw "Geen backups-directory gevonden op $BackupDir. Maak eerst een backup met backup.ps1"
        }
        $latest = Get-ChildItem (Join-Path $BackupDir 'kantoor_dashboard_*.zip') | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (-not $latest) {
            throw "Geen backup .zip bestanden gevonden in $BackupDir"
        }
        $BackupFile = $latest.FullName
    }

    if (-not (Test-Path $BackupFile)) {
        throw "Backup bestand niet gevonden: $BackupFile"
    }
    $restoreResult.backup = Split-Path $BackupFile -Leaf

    Write-Output "=== Restore test ==="
    Write-Output "Backup: $BackupFile"
    Write-Output ""

    # mysql client vinden
    $mysql = (Get-Command 'mysql.exe' -ErrorAction SilentlyContinue).Source
    if (-not $mysql) {
        $mysql = 'C:\xampp\mysql\bin\mysql.exe'
    }
    if (-not (Test-Path $mysql)) {
        throw "mysql.exe niet gevonden — kan restore niet testen"
    }

    $testDb = "${database}_test_restore"

    Write-Output "1. Uitpakken van backup..."
    $tempDir = Join-Path $env:TEMP "kantoor_restore_test_$(Get-Random)"
    New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
    try {
        Expand-Archive -Path $BackupFile -DestinationPath $tempDir -Force
        $sqlFile = Get-ChildItem $tempDir -Filter '*.sql' | Select-Object -First 1
        if (-not $sqlFile) {
            throw "Geen .sql bestand gevonden in backup"
        }
        Write-Output "   SQL bestand: $($sqlFile.Name) ($( [math]::Round($sqlFile.Length / 1KB) ) KB)"

        Write-Output "2. Test database aanmaken..."
        $tempCnf = Join-Path $env:TEMP "kantoor_restore_$(Get-Random).cnf"
        @"
[client]
user="$user"
password="$pass"
"@ | Set-Content -Path $tempCnf -Encoding ASCII

        try {
            # Database droppen als die nog bestaat, dan opnieuw aanmaken
            & $mysql --defaults-extra-file="$tempCnf" -h $hostname -P $port -e "DROP DATABASE IF EXISTS ``$testDb``; CREATE DATABASE ``$testDb`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
            if ($LASTEXITCODE -ne 0) { throw "Aanmaken test database mislukt" }
            Write-Output "   Test database '$testDb' aangemaakt"

            Write-Output "3. Backups SQL importeren in test database..."
            Get-Content -LiteralPath $sqlFile.FullName | & $mysql --defaults-extra-file="$tempCnf" -h $hostname -P $port $testDb
            if ($LASTEXITCODE -ne 0) { throw "Importeren backup mislukt" }
            Write-Output "   SQL geimporteerd"

            Write-Output "4. Valideren — tabellen tellen..."
            $tableCount = & $mysql --defaults-extra-file="$tempCnf" -h $hostname -P $port $testDb -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$testDb';"
            if ($LASTEXITCODE -ne 0 -or -not $tableCount) { throw "Tabellen tellen mislukt" }
            $tableCount = $tableCount.Trim()

            if ([int]$tableCount -lt 3) {
                throw "TEST MISLUKT: Minder dan 3 tabellen gevonden ($tableCount). Backup lijkt incompleet."
            }

            $restoreResult.ok = $true
            $restoreResult.detail = "Herstel geslaagd: $tableCount tabellen geimporteerd"

            Write-Output ""
            Write-Output "=== Restore test GESLAAGD ==="
            Write-Output "Test database '$testDb' bevat $tableCount tabellen en is hersteld vanuit backup."
        } finally {
            Remove-Item -LiteralPath $tempCnf -ErrorAction SilentlyContinue
        }

        if (-not $KeepTestDb) {
            Write-Output "5. Opruimen — test database verwijderen..."
            $tempCnf = Join-Path $env:TEMP "kantoor_restore_$(Get-Random).cnf"
            @"
[client]
user="$user"
password="$pass"
"@ | Set-Content -Path $tempCnf -Encoding ASCII
            try {
                & $mysql --defaults-extra-file="$tempCnf" -h $hostname -P $port -e "DROP DATABASE IF EXISTS ``$testDb``;"
            } finally {
                Remove-Item -LiteralPath $tempCnf -ErrorAction SilentlyContinue
            }
            Write-Output "   Opgeruimd"
        }
    } finally {
        Remove-Item -LiteralPath $tempDir -Recurse -ErrorAction SilentlyContinue
    }
} catch {
    $restoreResult.detail = $_.Exception.Message
    Write-Error $_.Exception.Message -ErrorAction Continue
} finally {
    if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }
    $markerPath = Join-Path $BackupDir 'restore-test.json'
    $restoreResult | ConvertTo-Json | Set-Content -Path $markerPath -Encoding UTF8
    Write-Output "Resultaat vastgelegd: $markerPath"
}

if ($restoreResult.ok) { exit 0 } else { exit 1 }
