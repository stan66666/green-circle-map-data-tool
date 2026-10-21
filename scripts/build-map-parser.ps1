param(
    [string]$WorkspacePath = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Import-Module (Join-Path $PSScriptRoot "StorageLifecycle.psm1") -Force
$ownsWorkspace = [string]::IsNullOrWhiteSpace($WorkspacePath)
if ($ownsWorkspace) {
    $workspace = Start-GreenCircleWorkspace -ProjectRoot $projectRoot -Purpose "build standalone map parser"
    $WorkspacePath = [string]$workspace.path
} else {
    $validated = Assert-GreenCircleWorkspacePath -ProjectRoot $projectRoot -WorkspacePath $WorkspacePath
    $workspace = [pscustomobject]@{ workspaceId = $validated.WorkspaceId; path = $validated.Path }
}
$workspaceSucceeded = $false
try {
    $buildRoot = Join-Path $WorkspacePath "parser-build"
    $distRoot = Join-Path $buildRoot "dist"
    $workRoot = Join-Path $buildRoot "work"
    $specRoot = Join-Path $buildRoot "spec"
    $parserRoot = Join-Path $distRoot "green-circle-parser"
    $configPath = Join-Path $projectRoot "config\map-parser.json"
    $entryPath = Join-Path $projectRoot "tools\parse_registered_map.py"
    $toolsRoot = Join-Path $projectRoot "tools"
    $runtimeToolsRoot = Join-Path $buildRoot "runtime-tools"

    $config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $entryText = Get-Content -LiteralPath $entryPath -Raw -Encoding UTF8
    $pythonParserVersion = [regex]::Match($entryText, 'PARSER_VERSION\s*=\s*"([^"]+)"').Groups[1].Value
    $pythonProfileSchemaVersion = [regex]::Match($entryText, 'PROFILE_SCHEMA_VERSION\s*=\s*(\d+)').Groups[1].Value
    $runtimeModules = @(
        [regex]::Matches($entryText, '_load_tool\("([^"]+)"\)') |
            ForEach-Object { $_.Groups[1].Value } |
            Sort-Object -Unique
    )
    if ($runtimeModules.Count -eq 0) { throw "No runtime parser modules were discovered" }
    $runtimeToolNames = @(
        $runtimeModules
        "random_integer_expression"
        "runtime_contract_recipe"
        "analyze_w3x"
        "extract_tower_profiles"
        "skill_mechanisms"
        "skill_source_decisions"
        "snapshot_identity"
        "coverage_ledger"
        "coverage_storage"
        "build_source_inventory"
        "build_coverage_evidence"
        "build_coverage_facts"
        "jass_static_graph"
        "build_mechanic_facts"
        "script_semantics"
        "mammoth_damage_text"
        "reviewed_combat_rules"
        "verified_tower_damage_text"
        "bounded_combat_review"
    ) | Sort-Object -Unique
    foreach ($runtimeToolName in $runtimeToolNames) {
        $runtimeToolPath = Join-Path $toolsRoot "$runtimeToolName.py"
        if (-not (Test-Path -LiteralPath $runtimeToolPath -PathType Leaf)) {
            throw "Runtime parser module is missing: $runtimeToolName"
        }
    }
    if ($pythonParserVersion -ne [string]$config.parserVersion) {
        throw "Parser version mismatch: config=$($config.parserVersion), Python=$pythonParserVersion"
    }
    if ([int]$pythonProfileSchemaVersion -ne [int]$config.profileSchemaVersion) {
        throw "Profile schema mismatch: config=$($config.profileSchemaVersion), Python=$pythonProfileSchemaVersion"
    }

    New-Item -ItemType Directory -Path $distRoot, $workRoot, $specRoot, $runtimeToolsRoot -Force | Out-Null
    foreach ($runtimeToolName in $runtimeToolNames) {
        Copy-Item -LiteralPath (Join-Path $toolsRoot "$runtimeToolName.py") -Destination $runtimeToolsRoot
    }
    New-Item -ItemType Directory -Path (Join-Path $runtimeToolsRoot "data") -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $toolsRoot "data/native-ability-defaults.json") -Destination (Join-Path $runtimeToolsRoot "data")
    Copy-Item -LiteralPath (Join-Path $toolsRoot "data/monster-display-rules.json") -Destination (Join-Path $runtimeToolsRoot "data")
    Copy-Item -LiteralPath (Join-Path $toolsRoot "data/mammoth-damage-blocks.json") -Destination (Join-Path $runtimeToolsRoot "data")
    Copy-Item -LiteralPath (Join-Path $toolsRoot "data/reviewed-combat-rules.json") -Destination (Join-Path $runtimeToolsRoot "data")
    Copy-Item -LiteralPath (Join-Path $toolsRoot "data/comparison-proof-policy.json") -Destination (Join-Path $runtimeToolsRoot "data")
    Copy-Item -LiteralPath (Join-Path $toolsRoot "data/bounded-combat-reviews.json") -Destination (Join-Path $runtimeToolsRoot "data")
    & python (Join-Path $toolsRoot "snapshot_identity.py") (Join-Path $runtimeToolsRoot "data/snapshot-rule-identity.json")
    if ($LASTEXITCODE -ne 0) { throw "Snapshot rule identity could not be frozen" }
    $pyInstallerArguments = @(
        "-m", "PyInstaller", "--noconfirm", "--clean",
        "--distpath", $distRoot,
        "--workpath", $workRoot,
        "--specpath", $specRoot,
        "--name", "green-circle-parser",
        "--console",
        "--add-data", "$runtimeToolsRoot;tools"
    )
    foreach ($runtimeModule in $runtimeModules) { $pyInstallerArguments += @("--hidden-import", $runtimeModule) }
    $pyInstallerArguments += $entryPath
    & python @pyInstallerArguments
    if ($LASTEXITCODE -ne 0) { throw "Standalone map parser build failed" }

    $parserExecutable = Join-Path $parserRoot "green-circle-parser.exe"
    if (-not (Test-Path -LiteralPath $parserExecutable)) { throw "Standalone map parser executable is missing after build" }
    $sourceFiles = [ordered]@{}
    $sourceFiles["data/native-ability-defaults.json"] = (Get-FileHash -LiteralPath (Join-Path $toolsRoot "data/native-ability-defaults.json") -Algorithm SHA256).Hash.ToLowerInvariant()
    $sourceFiles["data/monster-display-rules.json"] = (Get-FileHash -LiteralPath (Join-Path $toolsRoot "data/monster-display-rules.json") -Algorithm SHA256).Hash.ToLowerInvariant()
    $sourceFiles["data/mammoth-damage-blocks.json"] = (Get-FileHash -LiteralPath (Join-Path $toolsRoot "data/mammoth-damage-blocks.json") -Algorithm SHA256).Hash.ToLowerInvariant()
    $sourceFiles["data/reviewed-combat-rules.json"] = (Get-FileHash -LiteralPath (Join-Path $toolsRoot "data/reviewed-combat-rules.json") -Algorithm SHA256).Hash.ToLowerInvariant()
    $sourceFiles["data/bounded-combat-reviews.json"] = (Get-FileHash -LiteralPath (Join-Path $toolsRoot "data/bounded-combat-reviews.json") -Algorithm SHA256).Hash.ToLowerInvariant()
    foreach ($runtimeToolName in $runtimeToolNames) {
        $runtimeToolPath = Join-Path $toolsRoot "$runtimeToolName.py"
        $sourceFiles["$runtimeToolName.py"] = (Get-FileHash -LiteralPath $runtimeToolPath -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    @{
        parserVersion = [string]$config.parserVersion
        profileSchemaVersion = [int]$config.profileSchemaVersion
        builtAt = (Get-Date).ToUniversalTime().ToString("o")
        executableSha256 = (Get-FileHash -LiteralPath $parserExecutable -Algorithm SHA256).Hash.ToLowerInvariant()
        runtimeModules = $runtimeModules
        sourceFiles = $sourceFiles
    } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $parserRoot "build-info.json") -Encoding UTF8

    $workspaceSucceeded = $true
    [pscustomobject]@{
        parserRoot = $parserRoot
        parserVersion = [string]$config.parserVersion
        executableSha256 = (Get-FileHash -LiteralPath $parserExecutable -Algorithm SHA256).Hash.ToLowerInvariant()
        temporaryWorkspace = $workspace.path
    }
} finally {
    if ($ownsWorkspace) {
        $state = if ($workspaceSucceeded) { "success" } else { "failure" }
        Complete-GreenCircleWorkspace -ProjectRoot $projectRoot -Workspace $workspace -State $state
    }
}
