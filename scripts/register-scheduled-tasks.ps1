#Requires -Version 5.1
<#
.SYNOPSIS
    Registreert de KantoorDashboard-taken in Windows Taakplanner.

.DESCRIPTION
    Maakt (of werkt bij met -Force) de geplande taken die README.md voorschrijft:
      KantoorDashboard_SimplicateSync - dagelijks 19:00, incrementele debiteurensync
      KantoorDashboard_AlertCheck     - elke 10 minuten, alert-controle
                                       (deadline-mails liften hierop mee)
      KantoorDashboard_Backup        - dagelijks 23:00, database-backup
      KantoorDashboard_RestoreTest   - wekelijks zondag 06:00, restore-test
    De laatste twee worden via hun eigen -Schedule-modus geregistreerd, zodat
    het tijdstip op één plek gedefinieerd blijft (backup.ps1 resp.
    test_restore.ps1).
    Uitvoeren in een ELEVATED PowerShell. Paden zijn aanpasbaar voor de
    kantooromgeving, waar XAMPP of het project elders kan staan.

.PARAMETER PhpExe
    Volledig pad naar php.exe (default: C:\xampp\php\php.exe).

.PARAMETER ProjectDir
    Projectroot (default: de map boven scripts\).

.EXAMPLE
    pwsh .\scripts\register-scheduled-tasks.ps1
.EXAMPLE
    pwsh .\scripts\register-scheduled-tasks.ps1 -PhpExe 'D:\php\php.exe' -ProjectDir 'D:\kantoor-dashboard'
#>
[CmdletBinding()]
param(
    [string]$PhpExe = 'C:\xampp\php\php.exe',
    [string]$ProjectDir = (Split-Path $PSScriptRoot -Parent)
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $PhpExe)) {
    Write-Error "php.exe niet gevonden op $PhpExe (geef -PhpExe mee)."
    exit 1
}
foreach ($script in @('api\sync-cron.php', 'api\alert-cron.php')) {
    if (-not (Test-Path (Join-Path $ProjectDir $script))) {
        Write-Error "$script niet gevonden onder $ProjectDir (geef -ProjectDir mee)."
        exit 1
    }
}

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopOnIdleEnd

$syncAction = New-ScheduledTaskAction -Execute $PhpExe `
    -Argument "`"$(Join-Path $ProjectDir 'api\sync-cron.php')`"" `
    -WorkingDirectory $ProjectDir
$syncTrigger = New-ScheduledTaskTrigger -Daily -At '19:00'
Register-ScheduledTask -TaskName 'KantoorDashboard_SimplicateSync' `
    -Action $syncAction -Trigger $syncTrigger -Settings $settings `
    -Description 'KantoorDashboard: dagelijkse Simplicate debiteurensync (19:00).' -Force
Write-Output "Taak 'KantoorDashboard_SimplicateSync' geregistreerd (dagelijks 19:00)."

$alertAction = New-ScheduledTaskAction -Execute $PhpExe `
    -Argument "`"$(Join-Path $ProjectDir 'api\alert-cron.php')`"" `
    -WorkingDirectory $ProjectDir
# Herhalingsduur 10 jaar: de scheduler accepteert geen onbegrensde duur
# ([TimeSpan]::MaxValue valt buiten het XML-bereik).
$alertTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date) `
    -RepetitionInterval (New-TimeSpan -Minutes 10) `
    -RepetitionDuration (New-TimeSpan -Days 3650)
Register-ScheduledTask -TaskName 'KantoorDashboard_AlertCheck' `
    -Action $alertAction -Trigger $alertTrigger -Settings $settings `
    -Description 'KantoorDashboard: alert-controle elke 10 minuten (incl. deadline-mails).' -Force
Write-Output "Taak 'KantoorDashboard_AlertCheck' geregistreerd (elke 10 minuten)."

# Backup en restore-test via hun eigen -Schedule-modus: het tijdstip blijft
# gedefinieerd in backup.ps1 (dagelijks 23:00) resp. test_restore.ps1
# (wekelijks zondag 06:00).
$backupScript = Join-Path $ProjectDir 'backup.ps1'
if (-not (Test-Path $backupScript)) {
    Write-Error "backup.ps1 niet gevonden onder $ProjectDir."
    exit 1
}
& $backupScript -Schedule

$restoreScript = Join-Path $ProjectDir 'scripts\test_restore.ps1'
if (-not (Test-Path $restoreScript)) {
    Write-Error "test_restore.ps1 niet gevonden onder $ProjectDir."
    exit 1
}
& $restoreScript -Schedule
