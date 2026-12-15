#!/usr/bin/env pwsh
# .SYNOPSIS
#   Test of de meest recente backup hersteld kan worden en legt het resultaat
#   vast in restore-test.json (zichtbaar in het Status-scherm).
#   Aanroepen via: pwsh scripts\test_restore.ps1
# .PARAMETER BackupFile
#     Pad naar een specifiek backup .zip bestand. Default: meest recente in de backup-map
# .PARAMETER BackupDir
#     Map met backups. Default: BACKUP_DIR uit .env of buiten de webroot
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
    $action = New-ScheduledTaskAction -Execute 'pwsh' -Argument "-File `"$PSCommandPath`"" -WorkingDirectory $projectDir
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
    $BackupDir = if ($envVars['BACKUP_DIR']) {
        $envVars['BACKUP_DIR']
    } else {
        Join-Path (Split-Path (Split-Path $projectDir -Parent) -Parent) 'backups'
    }
}
# Relatief pad t.o.v. de projectroot oplossen, niet t.o.v. de werkmap van de taak.
if (-not [System.IO.Path]::IsPathRooted($BackupDir)) {
    $BackupDir = Join-Path $projectDir $BackupDir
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

    # Zoek mariadb.exe of mysql.exe in PATH, MariaDB Program Files of XAMPP.
    # Bij meerdere MariaDB-installaties wint de hoogste versie (numeriek
    # vergeleken, dus 11.10 > 11.4).
    $dbClient = $null
    foreach ($cmdName in @('mariadb.exe', 'mysql.exe')) {
        $found = (Get-Command $cmdName -ErrorAction SilentlyContinue).Source
        if ($found) { $dbClient = $found; break }
    }

    if (-not $dbClient) {
        $fallbackPaths = @(
            'C:\Program Files\MariaDB*\bin\mariadb.exe',
            'C:\Program Files\MariaDB*\bin\mysql.exe',
            'C:\Program Files (x86)\MariaDB*\bin\mariadb.exe',
            'C:\Program Files (x86)\MariaDB*\bin\mysql.exe',
            'C:\xampp\mysql\bin\mysql.exe'
        )
        foreach ($patternPath in $fallbackPaths) {
            $resolved = Get-Item $patternPath -ErrorAction SilentlyContinue |
                Sort-Object { try { [version]($_.Directory.Parent.Name -replace '[^\d.]', '') } catch { [version]'0.0' } } -Descending |
                Select-Object -First 1
            if ($resolved) { $dbClient = $resolved.FullName; break }
        }
    }

    if (-not $dbClient -or -not (Test-Path $dbClient)) {
        throw "mariadb.exe / mysql.exe niet gevonden - kan restore niet testen"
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

        # Strip USE/CREATE DATABASE/DROP DATABASE zodat de import nooit de
        # productiedatabase raakt. Latin1 lezen en schrijven is byte-veilig:
        # elke byte blijft behouden, ook bij niet-UTF8-data in de dump.
        Write-Output "2. Back-up opschonen (database-wissels verwijderen)..."
        $sanitizedSql = Join-Path $tempDir 'sanitized_restore.sql'
        $latin1 = [System.Text.Encoding]::GetEncoding(28591)
        $reader = [System.IO.StreamReader]::new($sqlFile.FullName, $latin1)
        $writer = [System.IO.StreamWriter]::new($sanitizedSql, $false, $latin1)
        $stripped = 0
        try {
            while ($null -ne ($line = $reader.ReadLine())) {
                if ($line -match '^\s*(USE|CREATE DATABASE|DROP DATABASE)\b') {
                    $stripped++
                    continue
                }
                $writer.WriteLine($line)
            }
        } finally {
            $reader.Dispose()
            $writer.Dispose()
        }
        Write-Output "   $stripped database-regel(s) verwijderd"

        # Fail-safe: nooit importeren als er toch nog een database-wissel in staat.
        $reader = [System.IO.StreamReader]::new($sanitizedSql, $latin1)
        try {
            while ($null -ne ($line = $reader.ReadLine())) {
                if ($line -match '^\s*(USE|CREATE DATABASE|DROP DATABASE)\b') {
                    throw "Back-up bevat nog een USE/CREATE DATABASE-regel; import afgebroken om de productiedatabase niet te raken."
                }
            }
        } finally {
            $reader.Dispose()
        }

        Write-Output "3. Test database aanmaken..."
        $tempCnf = Join-Path $env:TEMP "kantoor_restore_$(Get-Random).cnf"
        @"
[client]
user="$user"
password="$pass"
"@ | Set-Content -Path $tempCnf -Encoding ASCII

        try {
            & $dbClient --defaults-extra-file="$tempCnf" -h $hostname -P $port -e "DROP DATABASE IF EXISTS ``$testDb``; CREATE DATABASE ``$testDb`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
            if ($LASTEXITCODE -ne 0) { throw "Aanmaken test database mislukt (controleer rechten op $testDb)" }
            Write-Output "   Test database '$testDb' aangemaakt"

            Write-Output "4. Backups SQL importeren in test database..."
            $sourcePath = $sanitizedSql -replace '\\', '/'
            & $dbClient --defaults-extra-file="$tempCnf" -h $hostname -P $port --default-character-set=utf8mb4 $testDb -e "SOURCE $sourcePath;"
            if ($LASTEXITCODE -ne 0) { throw "Importeren backup mislukt" }
            Write-Output "   SQL geimporteerd"

            Write-Output "5. Valideren - tabellen tellen..."
            $tableCount = & $dbClient --defaults-extra-file="$tempCnf" -h $hostname -P $port $testDb -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$testDb';"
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
            if (-not $KeepTestDb -and (Test-Path $tempCnf)) {
                Write-Output "6. Opruimen - test database verwijderen..."
                & $dbClient --defaults-extra-file="$tempCnf" -h $hostname -P $port -e "DROP DATABASE IF EXISTS ``$testDb``;"
                if ($LASTEXITCODE -ne 0) {
                    Write-Warning "Kon testdatabase '$testDb' niet verwijderen."
                } else {
                    Write-Output "   Opgeruimd"
                }
            }
            Remove-Item -LiteralPath $tempCnf -ErrorAction SilentlyContinue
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
    # utf8NoBOM: api/backup-status.php leest dit met json_decode, dat stopt bij een BOM.
    $restoreResult | ConvertTo-Json | Set-Content -Path $markerPath -Encoding utf8NoBOM
    Write-Output "Resultaat vastgelegd: $markerPath"
}

if ($restoreResult.ok) { exit 0 } else { exit 1 }
