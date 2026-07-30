param(
    [string]$Version,
    [string]$Runtime = "win-x64",
    [switch]$BumpPatch
)

$ErrorActionPreference = "Stop"

$workspaceRoot = Split-Path -Parent $PSScriptRoot
$projectPath = Join-Path $workspaceRoot "FolderMaker.WinForms\FolderMaker.WinForms\FolderMaker.WinForms.csproj"
$issPath = Join-Path $PSScriptRoot "FolderMaker.iss"
$publishDir = Join-Path $workspaceRoot "FolderMaker.WinForms\FolderMaker.WinForms\bin\Release\net8.0-windows\$Runtime\publish"

function Get-ProjectXml {
    param(
        [string]$CsprojPath
    )

    [xml](Get-Content -Path $CsprojPath -Raw)
}

function Get-ProjectPropertyValue {
    param(
        [xml]$ProjectXml,
        [string[]]$PropertyNames
    )

    foreach ($propertyName in $PropertyNames) {
        $match = Select-Xml -Xml $ProjectXml -XPath "/Project/PropertyGroup/$propertyName" | Select-Object -First 1
        if ($match -and -not [string]::IsNullOrWhiteSpace($match.Node.InnerText)) {
            return $match.Node.InnerText.Trim()
        }
    }

    return $null
}

function Set-ProjectPropertyValue {
    param(
        [xml]$ProjectXml,
        [string]$PropertyName,
        [string]$PropertyValue
    )

    $propertyNode = Select-Xml -Xml $ProjectXml -XPath "/Project/PropertyGroup/$PropertyName" | Select-Object -First 1
    if ($propertyNode) {
        $propertyNode.Node.InnerText = $PropertyValue
        return
    }

    $propertyGroup = Select-Xml -Xml $ProjectXml -XPath "/Project/PropertyGroup" | Select-Object -First 1
    if (-not $propertyGroup) {
        throw "Geen PropertyGroup gevonden in projectbestand."
    }

    $newNode = $ProjectXml.CreateElement($PropertyName)
    $newNode.InnerText = $PropertyValue
    [void]$propertyGroup.Node.AppendChild($newNode)
}

function Get-ProjectVersion {
    param(
        [xml]$ProjectXml
    )

    $version = Get-ProjectPropertyValue -ProjectXml $ProjectXml -PropertyNames @("Version", "AssemblyVersion", "FileVersion")
    if (-not [string]::IsNullOrWhiteSpace($version)) {
        return $version
    }

    throw "Geen versie gevonden in projectbestand."
}

function Convert-ToFileVersion {
    param(
        [string]$RawVersion
    )

    $numericPart = ($RawVersion -split "-", 2)[0]
    $segments = $numericPart.Split(".")

    if ($segments.Count -eq 0) {
        throw "Ongeldige versie: $RawVersion"
    }

    $normalizedSegments = @()
    foreach ($segment in $segments) {
        if ($segment -notmatch "^\d+$") {
            throw "Versie bevat niet-numerieke segmenten en kan niet als bestandsversie worden gebruikt: $RawVersion"
        }

        $normalizedSegments += [int]$segment
    }

    if ($normalizedSegments.Count -gt 4) {
        $normalizedSegments = $normalizedSegments[0..3]
    }

    while ($normalizedSegments.Count -lt 4) {
        $normalizedSegments += 0
    }

    return ($normalizedSegments -join ".")
}

function Get-BumpedPatchVersion {
    param(
        [string]$RawVersion
    )

    $numericPart = ($RawVersion -split "-", 2)[0]
    $segments = $numericPart.Split(".")

    if ($segments.Count -lt 2) {
        throw "Versie moet minimaal major.minor bevatten om patch te verhogen: $RawVersion"
    }

    $major = [int]$segments[0]
    $minor = [int]$segments[1]
    $patch = if ($segments.Count -ge 3) { [int]$segments[2] + 1 } else { 1 }

    return "$major.$minor.$patch"
}

$projectXml = Get-ProjectXml -CsprojPath $projectPath
$currentVersion = Get-ProjectVersion -ProjectXml $projectXml

if ($BumpPatch.IsPresent) {
    $Version = Get-BumpedPatchVersion -RawVersion $currentVersion
    Write-Host "Patchversie verhoogd: $currentVersion -> $Version"
}
elseif ([string]::IsNullOrWhiteSpace($Version)) {
    $Version = $currentVersion
    Write-Host "Versie niet meegegeven. Gebruik versie uit projectbestand: $Version"
}

$fileVersion = Convert-ToFileVersion -RawVersion $Version

if ($BumpPatch.IsPresent -or ($Version -ne $currentVersion)) {
    Set-ProjectPropertyValue -ProjectXml $projectXml -PropertyName "Version" -PropertyValue $Version
    Set-ProjectPropertyValue -ProjectXml $projectXml -PropertyName "AssemblyVersion" -PropertyValue $fileVersion
    Set-ProjectPropertyValue -ProjectXml $projectXml -PropertyName "FileVersion" -PropertyValue $fileVersion
    $projectXml.Save($projectPath)
    Write-Host "Projectversies bijgewerkt in csproj: $Version / $fileVersion"
    $projectXml = Get-ProjectXml -CsprojPath $projectPath
}

$appName = Get-ProjectPropertyValue -ProjectXml $projectXml -PropertyNames @("Product", "Title", "AssemblyName")
if ([string]::IsNullOrWhiteSpace($appName)) {
    $appName = "FolderMaker"
}

$publisherName = Get-ProjectPropertyValue -ProjectXml $projectXml -PropertyNames @("Company")
if ([string]::IsNullOrWhiteSpace($publisherName)) {
    $publisherName = "Onbekende uitgever"
}

$authorName = Get-ProjectPropertyValue -ProjectXml $projectXml -PropertyNames @("Authors")
if ([string]::IsNullOrWhiteSpace($authorName)) {
    $authorName = $publisherName
}

$setupIconPath = Join-Path $workspaceRoot "FolderMaker.WinForms\FolderMaker.WinForms\Assets\FolderMaker.ico"

Write-Host "Stap 1/3: Applicatie publiceren ($Runtime, self-contained)..."
dotnet publish $projectPath -c Release -r $Runtime --self-contained true /p:PublishSingleFile=true

if (-not (Test-Path $publishDir)) {
    throw "Publish-map niet gevonden: $publishDir"
}

$innoCompilerCandidates = @(
    "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
    "${env:ProgramFiles}\Inno Setup 6\ISCC.exe",
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
)

$innoCompiler = $innoCompilerCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $innoCompiler) {
    $checkedPaths = $innoCompilerCandidates -join ", "
    throw "Inno Setup compiler niet gevonden. Gecontroleerde paden: $checkedPaths. Installeer Inno Setup 6 vanaf https://jrsoftware.org/isdl.php"
}

Write-Host "Stap 2/3: Installer script compileren..."
$innoArguments = @(
    "/DMyAppVersion=$Version",
    "/DMyAppFileVersion=$fileVersion",
    "/DMyAppName=$appName",
    "/DMyAppPublisher=$publisherName",
    "/DMyAppAuthor=$authorName",
    "/DMySetupIconPath=$setupIconPath",
    $issPath
)

& $innoCompiler @innoArguments

if ($LASTEXITCODE -ne 0) {
    throw "Installer compilatie is mislukt met exitcode $LASTEXITCODE"
}

$outputInstaller = Join-Path $PSScriptRoot "Output\Mappenstructuur-Fisc-Account-Setup.exe"

if (-not (Test-Path $outputInstaller)) {
    throw "Installer niet gevonden op verwachte locatie: $outputInstaller"
}

Write-Host "Stap 3/3: Klaar. Installer aangemaakt:"
Write-Host $outputInstaller
