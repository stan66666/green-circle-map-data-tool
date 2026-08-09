param()

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$packagingRoot = Join-Path $projectRoot ".packaging"
$distRoot = Join-Path $packagingRoot "parser-dist"
$workRoot = Join-Path $packagingRoot "parser-build"
$specRoot = Join-Path $packagingRoot "spec"
$parserRoot = Join-Path $distRoot "green-circle-parser"
$configPath = Join-Path $projectRoot "config\map-parser.json"
$entryPath = Join-Path $projectRoot "tools\parse_registered_map.py"
$toolsRoot = Join-Path $projectRoot "tools"

$config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
$entryText = Get-Content -LiteralPath $entryPath -Raw -Encoding UTF8
$pythonParserVersion = [regex]::Match($entryText, 'PARSER_VERSION\s*=\s*"([^"]+)"').Groups[1].Value
$pythonProfileSchemaVersion = [regex]::Match($entryText, 'PROFILE_SCHEMA_VERSION\s*=\s*(\d+)').Groups[1].Value
$runtimeModules = @(
    [regex]::Matches($entryText, '_load_tool\("([^"]+)"\)') |
        ForEach-Object { $_.Groups[1].Value } |
        Sort-Object -Unique
)
if ($runtimeModules.Count -eq 0) {
    throw "No runtime parser modules were discovered"
}
if ($pythonParserVersion -ne [string]$config.parserVersion) {
    throw "Parser version mismatch: config=$($config.parserVersion), Python=$pythonParserVersion"
}
if ([int]$pythonProfileSchemaVersion -ne [int]$config.profileSchemaVersion) {
    throw "Profile schema mismatch: config=$($config.profileSchemaVersion), Python=$pythonProfileSchemaVersion"
}

New-Item -ItemType Directory -Path $distRoot, $workRoot, $specRoot -Force | Out-Null
$pyInstallerArguments = @(
    "-m",
    "PyInstaller",
    "--noconfirm",
    "--clean",
    "--distpath", $distRoot,
    "--workpath", $workRoot,
    "--specpath", $specRoot,
    "--name", "green-circle-parser",
    "--console",
    "--add-data", "$toolsRoot;tools"
)
foreach ($runtimeModule in $runtimeModules) {
    $pyInstallerArguments += @("--hidden-import", $runtimeModule)
}
$pyInstallerArguments += $entryPath
& python @pyInstallerArguments
if ($LASTEXITCODE -ne 0) {
    throw "Standalone map parser build failed"
}

$parserExecutable = Join-Path $parserRoot "green-circle-parser.exe"
if (-not (Test-Path -LiteralPath $parserExecutable)) {
    throw "Standalone map parser executable is missing after build"
}

$sourceFiles = [ordered]@{}
Get-ChildItem -LiteralPath $toolsRoot -Filter "*.py" -File | Sort-Object Name | ForEach-Object {
    $sourceFiles[$_.Name] = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
}
@{
    parserVersion = [string]$config.parserVersion
    profileSchemaVersion = [int]$config.profileSchemaVersion
    builtAt = (Get-Date).ToUniversalTime().ToString("o")
    executableSha256 = (Get-FileHash -LiteralPath $parserExecutable -Algorithm SHA256).Hash.ToLowerInvariant()
    runtimeModules = $runtimeModules
    sourceFiles = $sourceFiles
} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $parserRoot "build-info.json") -Encoding UTF8

[pscustomobject]@{
    parserRoot = $parserRoot
    parserVersion = [string]$config.parserVersion
    executableSha256 = (Get-FileHash -LiteralPath $parserExecutable -Algorithm SHA256).Hash.ToLowerInvariant()
}
