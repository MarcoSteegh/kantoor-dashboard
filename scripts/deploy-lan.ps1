<#
.SYNOPSIS
    Deploy de app naar de productieserver op het kantoor-LAN via OpenSSH.

.DESCRIPTION
    Bouwt de frontend, legt die + de PHP-backend in een staging-map, maakt een
    tarball (zelfde uitsluitingen als .github/workflows/deploy.yml) en plaatst
    die via scp op de server. Daarna draaien de migraties op afstand:
    php scripts/migrate.php --backup

    Configuratie: maak deploy-lan.config.json (kopie van
    deploy-lan.config.example.json) in de projectroot. CLI-parameters
    overschrijven de config; ontbrekende waarden worden gevraagd.

.EXAMPLE
    .\scripts\deploy-lan.ps1
    .\scripts\deploy-lan.ps1 -SshHost 192.168.1.20 -User deploy -Path "C:/xampp/htdocs/kantoor-dashboard" -SkipBuild
#>
[CmdletBinding()]
param(
    [string]$SshHost,
    [string]$User,
    [int]$Port,
    [string]$Path,
    [string]$SshKey,
    [string]$Php,
    [ValidateSet('cmd','bash')]
    [string]$RemoteShell = 'cmd',
    [switch]$SkipBuild,
    [switch]$SkipMigrate,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

# --- Config laden (deploy-lan.config.json, niet in git) ---------------------
$cfg = @{}
$configPath = Join-Path $root 'deploy-lan.config.json'
if (Test-Path $configPath) {
    $cfg = Get-Content -Raw $configPath | ConvertFrom-Json
}

function Get-Value([string]$name, $default) {
    if (-not [string]::IsNullOrWhiteSpace($name)) { return $name }
    return $default
}

$SshHost  = Get-Value $SshHost  $cfg.sshHost
$User     = Get-Value $User     $cfg.user
$Port     = if ($Port -gt 0) { $Port } elseif ($cfg.port) { [int]$cfg.port } else { 22 }
$Path     = Get-Value $Path     $cfg.path
$SshKey   = Get-Value $SshKey   $cfg.sshKey
$Php      = Get-Value $Php ($(if ($cfg.php) { $cfg.php } else { 'php' }))

$missing = @()
if (-not $SshHost) { $missing += 'SshHost' }
if (-not $User)    { $missing += 'User' }
if (-not $Path)    { $missing += 'Path' }
if ($missing.Count -gt 0) {
    Write-Host "Ontbrekende deploy-gegevens: $($missing -join ', ')"
    Write-Host "Maak deploy-lan.config.json (zie deploy-lan.config.example.json) of geef ze als parameter."
    exit 1
}

if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
    Write-Host 'OpenSSH-client niet gevonden op dit systeem.' -ForegroundColor Red
    exit 1
}

# --- 1. Build ---------------------------------------------------------------
if (-not $SkipBuild) {
    Write-Host '>> Frontend bouwen (npm run build) ...'
    Push-Location $root
    try { npm run build } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { Write-Host 'Build mislukt.' -ForegroundColor Red; exit $LASTEXITCODE }
} else {
    Write-Host '>> Build overgeslagen (-SkipBuild)'
}

# --- 2. Staging-map (deploy-set, zelfde uitsluitingen als deploy.yml) -------
$staging = Join-Path $env:TEMP 'kantoor-deploy-staging'
$tarball = Join-Path $env:TEMP 'kantoor-deploy.tar.gz'
$remoteTar = 'kantoor-deploy.tar.gz'

try {
    if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
    New-Item -ItemType Directory -Path $staging | Out-Null

    Write-Host '>> Deploy-set samenstellen ...'
    & robocopy $root $staging /MIR /NFL /NDL /NJH /NJS /NP `
        /XD .git .github node_modules test-results backups uploads dist tests e2e `
        /XF cookies.txt *.log .env .env.docker .env.test deploy-lan.config.json | Out-Null
    if ($LASTEXITCODE -ge 8) { Write-Host 'Staging-kopie mislukt.' -ForegroundColor Red; exit 1 }

    $distDir = Join-Path $root 'dist'
    if (-not (Test-Path $distDir)) {
        Write-Host 'dist/ ontbreekt - bouw eerst met npm run build (of laat -SkipBuild weg).' -ForegroundColor Red
        exit 1
    }
    Copy-Item -Path (Join-Path $distDir '*') -Destination $staging -Recurse -Force

    # --- 3. Tarball maken ---------------------------------------------------
    Write-Host '>> Tarball maken ...'
    if (Test-Path $tarball) { Remove-Item -Force $tarball }
    & tar -czf $tarball -C $staging .
    if ($LASTEXITCODE -ne 0) { Write-Host 'Tarball maken mislukt.' -ForegroundColor Red; exit $LASTEXITCODE }

    # --- 4. Upload + migraties via SSH --------------------------------------
    $sshArgs  = @()
    $scpArgs  = @()
    if ($SshKey) { $sshArgs += @('-i', $SshKey); $scpArgs += @('-i', $SshKey) }
    if ($Port -and $Port -ne 22) { $sshArgs += @('-p', $Port); $scpArgs += @('-P', $Port) }

    Write-Host ">> Uploaden naar ${User}@${SshHost}:${Path} ..."
    if ($DryRun) {
        Write-Host "   [dry-run] scp -q $($scpArgs -join ' ') $tarball ${User}@${SshHost}:$remoteTar"
    } else {
        & scp -q @scpArgs $tarball "${User}@${SshHost}:${remoteTar}"
        if ($LASTEXITCODE -ne 0) { Write-Host 'Upload mislukt.' -ForegroundColor Red; exit $LASTEXITCODE }
    }

    if (-not $SkipMigrate) {
        if ($RemoteShell -eq 'bash') {
            $remoteCmd = "cd '$Path' && tar -xzf '~/$remoteTar' && rm -f '~/$remoteTar' && $Php scripts/migrate.php --backup"
        } else {
            $remoteCmd = "cd /d `"$Path`" && tar -xzf `"%USERPROFILE%\$remoteTar`" && del /q `"%USERPROFILE%\$remoteTar`" && $Php scripts\migrate.php --backup"
        }
        Write-Host '>> Migraties op de server (migrate.php --backup) ...'
        if ($DryRun) {
            Write-Host "   [dry-run] ssh $($sshArgs -join ' ') ${User}@${SshHost} $remoteCmd"
        } else {
            & ssh @sshArgs "${User}@${SshHost}" $remoteCmd
            if ($LASTEXITCODE -ne 0) { Write-Host 'Migraties op de server mislukt.' -ForegroundColor Red; exit $LASTEXITCODE }
        }
    }

    Write-Host ''
    Write-Host 'Deploy gereed.' -ForegroundColor Green
    Write-Host "Doel: ${User}@${SshHost}:${Path}"
    if ($SkipMigrate) { Write-Host 'Migraties overgeslagen (-SkipMigrate): draai op de server zelf: php scripts\migrate.php --backup' }
} finally {
    if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
    if (Test-Path $tarball) { Remove-Item -Force $tarball }
}
