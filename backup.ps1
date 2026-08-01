#!/usr/bin/env pwsh
# .SYNOPSIS
#   Maakt een MySQL-dump van de kantoor_dashboard database.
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
    $action = New-ScheduledTaskAction -Execute "pwsh" -Argument "-File `"$PSCommandPath`""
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

$backupDir = Join-Path (Split-Path (Split-Path $scriptDir -Parent) -Parent) 'backups'
if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir -Force | Out-Null }

$timestamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$filename  = "kantoor_dashboard_$timestamp.sql"
$filepath  = Join-Path $backupDir $filename

$mysqldump = (Get-Command 'mysqldump.exe' -ErrorAction SilentlyContinue).Source
if (-not $mysqldump) {
    $mysqldump = 'C:\xampp\mysql\bin\mysqldump.exe'
}
if (-not (Test-Path $mysqldump)) {
    Write-Error "mysqldump niet gevonden — installeer MySQL of pas pad aan."
    exit 1
}

Write-Output "Backup wordt gemaakt: $filepath"

# Gebruik temp config bestand i.p.v. MYSQL_PWD om wachtwoord niet in process env te lekken
$tempCnf = Join-Path $env:TEMP "kantoor_backup_$(Get-Random).cnf"
@"
[client]
user="$user"
password="$pass"
"@ | Set-Content -Path $tempCnf -Encoding ASCII
try {
    & $mysqldump --defaults-extra-file="$tempCnf" -h $hostname -P $port --databases $database --routines --skip-lock-tables | Out-File -FilePath $filepath -Encoding utf8NoBOM
} finally {
    Remove-Item -LiteralPath $tempCnf -ErrorAction SilentlyContinue
}

if ($LASTEXITCODE -ne 0) {
    Write-Error "mysqldump mislukt (exit $LASTEXITCODE)"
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
