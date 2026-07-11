#!/usr/bin/env pwsh
param()

$errors = 0
$files = @('backup.ps1', 'scripts/test_restore.ps1')

foreach ($file in $files) {
    $fullPath = Join-Path $PSScriptRoot '..' $file
    if (-not (Test-Path $fullPath)) {
        Write-Error "FILE NOT FOUND: $file"
        $errors++
        continue
    }
    try {
        $null = [System.Management.Automation.Language.Parser]::ParseFile($fullPath, [ref] $null, [ref] $null)
        Write-Output "OK: $file"
    } catch {
        Write-Error "PARSE ERROR: $file -- $_"
        $errors++
    }
}

if ($errors -gt 0) { exit 1 }
