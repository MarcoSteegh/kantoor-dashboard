#!/usr/bin/env pwsh
# .SYNOPSIS
#   Maakt een MariaDB/MySQL-dump van de kantoor_dashboard database.
#   Aanroepen via: pwsh backup.ps1
#   Of schedule via: pwsh backup.ps1 -Schedule
# .PARAMETER Schedule
#   Maakt een Windows Task Scheduler taak voor dagelijkse backup om 23:00

param(
    [switch]$Schedule
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path $PSCommandPath -Parent

if ($Schedule) {
    $taskName = "KantoorDashboard_Backup"
    $action = New-ScheduledTaskAction -Execute "pwsh" -Argument "-File `"$PSCommandPath`"" -WorkingDirectory $scriptDir
    $trigger = New-ScheduledTaskTrigger -Daily -At "23:00"
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopOnIdleEnd
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force
    Write-Output "Taak '$taskName' aangemaakt. Draait dagelijks om 23:00."
    exit 0
}

# Lees .env
$envFile = Join-Path $scriptDir '.env'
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

# Respecteer BACKUP_DIR uit .env indien ingesteld, anders fallback buiten de
# webroot. Een relatief pad wordt t.o.v. de projectroot opgelost (niet t.o.v. de
# werkmap van de geplande taak, die standaard C:\Windows\System32 is).
$backupDir = $envVars['BACKUP_DIR']
if (-not $backupDir) {
    $backupDir = Join-Path (Split-Path (Split-Path $scriptDir -Parent) -Parent) 'backups'
} elseif (-not [System.IO.Path]::IsPathRooted($backupDir)) {
    $backupDir = Join-Path $scriptDir $backupDir
}
if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir -Force | Out-Null }

$timestamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$filename  = "kantoor_dashboard_$timestamp.sql"
$filepath  = Join-Path $backupDir $filename

# Zoek mariadb-dump.exe of mysqldump.exe in PATH, MariaDB Program Files of
# XAMPP. Bij meerdere MariaDB-installaties wint de hoogste versie (numeriek
# vergeleken, dus 11.10 > 11.4).
$dumpBin = $null
foreach ($cmdName in @('mariadb-dump.exe', 'mysqldump.exe')) {
    $found = (Get-Command $cmdName -ErrorAction SilentlyContinue).Source
    if ($found) { $dumpBin = $found; break }
}

if (-not $dumpBin) {
    $fallbackPaths = @(
        'C:\Program Files\MariaDB*\bin\mariadb-dump.exe',
        'C:\Program Files\MariaDB*\bin\mysqldump.exe',
        'C:\Program Files (x86)\MariaDB*\bin\mariadb-dump.exe',
        'C:\Program Files (x86)\MariaDB*\bin\mysqldump.exe',
        'C:\xampp\mysql\bin\mysqldump.exe'
    )
    foreach ($patternPath in $fallbackPaths) {
        $resolved = Get-Item $patternPath -ErrorAction SilentlyContinue |
            Sort-Object { try { [version]($_.Directory.Parent.Name -replace '[^\d.]', '') } catch { [version]'0.0' } } -Descending |
            Select-Object -First 1
        if ($resolved) { $dumpBin = $resolved.FullName; break }
    }
}

if (-not $dumpBin -or -not (Test-Path $dumpBin)) {
    Write-Error "mariadb-dump / mysqldump niet gevonden - installeer MariaDB/MySQL of voeg de bin-map toe aan PATH."
    exit 1
}

Write-Output "Backup wordt gemaakt met $($dumpBin): $filepath"

# Gebruik temp config bestand i.p.v. MYSQL_PWD om wachtwoord niet in process env te lekken
$tempCnf = Join-Path $env:TEMP "kantoor_backup_$(Get-Random).cnf"
@"
[client]
user="$user"
password="$pass"
"@ | Set-Content -Path $tempCnf -Encoding ASCII
try {
    # --result-file laat de dump zelf de bytes schrijven. Via de PowerShell-
    # pipeline zou de uitvoer als tekst gedecodeerd en opnieuw geëncodeerd
    # worden, wat utf8mb4-inhoud kan verminken.
    & $dumpBin --defaults-extra-file="$tempCnf" -h $hostname -P $port --databases $database --routines --skip-lock-tables --result-file="$filepath"
} finally {
    Remove-Item -LiteralPath $tempCnf -ErrorAction SilentlyContinue
}

if ($LASTEXITCODE -ne 0) {
    # Laat geen half geschreven dump achter.
    Remove-Item -LiteralPath $filepath -ErrorAction SilentlyContinue
    Write-Error "Database-dump mislukt (exit $LASTEXITCODE)"
    exit 1
}

# Comprimeer met ingebouwde compressie
Compress-Archive -Path $filepath -DestinationPath "$filepath.zip" -CompressionLevel Optimal -Force
Remove-Item -Path $filepath -Force
Write-Output "Gecomprimeerd naar $filepath.zip"

Write-Output "Backup voltooid: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"

# Houd max 30 backups, verwijder oudere
$pattern = Join-Path $backupDir 'kantoor_dashboard_*'
Get-ChildItem $pattern | Sort-Object Name -Descending | Select-Object -Skip 30 | Remove-Item -Force
Write-Output "Max 30 backups bewaard. Oudere verwijderd."
