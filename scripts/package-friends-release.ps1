param(
    [string]$Version = "",
    [string]$OutputRoot = ".packaging\release",
    [switch]$AllowDirtyWorktree
)

$ErrorActionPreference = "Stop"
Import-Module Microsoft.PowerShell.Utility -ErrorAction Stop
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$packageMetadata = Get-Content -LiteralPath (Join-Path $projectRoot "package.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$sourceVersion = [string]$packageMetadata.version
if (-not $Version) {
    $Version = $sourceVersion
} elseif ($Version -ne $sourceVersion) {
    throw "分享包版本 $Version 与 package.json 版本 $sourceVersion 不一致；请先更新唯一版本源"
}
$gitCommit = (& git -C $projectRoot rev-parse --verify HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or -not $gitCommit) {
    throw "无法读取 Git 提交信息"
}
$gitBranch = (& git -C $projectRoot branch --show-current).Trim()
$gitChanges = @(& git -C $projectRoot status --porcelain=v1 --untracked-files=all)
$gitDirty = $gitChanges.Count -gt 0
$outputBase = [System.IO.Path]::GetFullPath((Join-Path $projectRoot $OutputRoot))
$packagingRoot = [System.IO.Path]::GetFullPath((Join-Path $projectRoot ".packaging"))
$productName = "无聊的小工具"
$portableName = "$productName-v$Version-Windows-x64"
$portableRoot = Join-Path $outputBase $portableName
$archivePath = Join-Path $outputBase "$portableName.zip"
$parserRoot = Join-Path $projectRoot ".packaging\parser-dist\green-circle-parser"
$parserConfig = Get-Content -LiteralPath (Join-Path $projectRoot "config\map-parser.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$parserVersion = [string]$parserConfig.parserVersion
$profileSchemaVersion = [int]$parserConfig.profileSchemaVersion

if (-not $outputBase.StartsWith($packagingRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "输出目录必须位于项目 .packaging 目录内"
}

& (Join-Path $PSScriptRoot "release-gate.ps1") -Phase PrePackage -AllowDirtyWorktree:$AllowDirtyWorktree | Out-Host
if ($LASTEXITCODE -ne 0) {
    throw "分享包发布预检未通过，已停止打包"
}

& (Join-Path $PSScriptRoot "build-map-parser.ps1") | Out-Host
if ($LASTEXITCODE -ne 0) {
    throw "独立地图解析器构建失败，已停止打包"
}

$parserBuildInfoPath = Join-Path $parserRoot "build-info.json"
if (-not (Test-Path -LiteralPath $parserBuildInfoPath)) {
    throw "解析器缺少构建清单，已停止打包"
}
$parserBuildInfo = Get-Content -LiteralPath $parserBuildInfoPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (
    [string]$parserBuildInfo.parserVersion -ne $parserVersion -or
    [int]$parserBuildInfo.profileSchemaVersion -ne $profileSchemaVersion
) {
    throw "解析器构建清单与当前版本配置不一致，已停止打包"
}
foreach ($sourceFile in $parserBuildInfo.sourceFiles.PSObject.Properties) {
    $sourcePath = Join-Path (Join-Path $projectRoot "tools") $sourceFile.Name
    if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
        throw "解析器运行源码缺失：$($sourceFile.Name)"
    }
    $recordedHash = [string]$sourceFile.Value
    $currentHash = (Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($recordedHash -ne $currentHash) {
        throw "解析器源码在构建后发生变化：$($sourceFile.Name)"
    }
}

$requiredPaths = @(
    (Join-Path $projectRoot "dist\electron\main.js"),
    (Join-Path $projectRoot "dist\electron\comparison-worker.js"),
    (Join-Path $projectRoot "dist\electron\preload.cjs"),
    (Join-Path $projectRoot "dist\renderer\index.html"),
    (Join-Path $projectRoot "node_modules\electron\dist\electron.exe"),
    (Join-Path $parserRoot "green-circle-parser.exe"),
    (Join-Path $projectRoot "app_data\database\green-circle.db"),
    (Join-Path $projectRoot "app_data\maps")
)
foreach ($requiredPath in $requiredPaths) {
    if (-not (Test-Path -LiteralPath $requiredPath)) {
        throw "缺少打包必需文件：$requiredPath"
    }
}

New-Item -ItemType Directory -Path $outputBase -Force | Out-Null
if (Test-Path -LiteralPath $portableRoot) {
    Remove-Item -LiteralPath $portableRoot -Recurse -Force
}
if (Test-Path -LiteralPath $archivePath) {
    Remove-Item -LiteralPath $archivePath -Force
}

New-Item -ItemType Directory -Path $portableRoot -Force | Out-Null
Copy-Item -Path (Join-Path $projectRoot "node_modules\electron\dist\*") -Destination $portableRoot -Recurse -Force
Move-Item -LiteralPath (Join-Path $portableRoot "electron.exe") -Destination (Join-Path $portableRoot "$productName.exe")

$resourcesRoot = Join-Path $portableRoot "resources"
$appRoot = Join-Path $resourcesRoot "app"
New-Item -ItemType Directory -Path $appRoot -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot "dist") -Destination (Join-Path $appRoot "dist") -Recurse -Force
@{
    name = "green-circle-map-manager"
    productName = $productName
    version = $Version
    private = $true
    type = "module"
    main = "dist/electron/main.js"
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $appRoot "package.json") -Encoding UTF8

Copy-Item -LiteralPath $parserRoot -Destination (Join-Path $resourcesRoot "parser") -Recurse -Force

$seedRoot = Join-Path $resourcesRoot "seed-app-data"
New-Item -ItemType Directory -Path (Join-Path $seedRoot "database") -Force | Out-Null
$sourceMaps = Join-Path $projectRoot "app_data\maps"
$seedMaps = Join-Path $seedRoot "maps"
$env:GREEN_CIRCLE_PACKAGE_SOURCE_MAPS = $sourceMaps
$env:GREEN_CIRCLE_PACKAGE_SEED_MAPS = $seedMaps
$copyCode = @"
import os
import shutil

shutil.copytree(
    os.environ["GREEN_CIRCLE_PACKAGE_SOURCE_MAPS"],
    os.environ["GREEN_CIRCLE_PACKAGE_SEED_MAPS"],
    dirs_exist_ok=True,
    ignore=shutil.ignore_patterns(".parse-*"),
)
"@
$copyCode | python -
if ($LASTEXITCODE -ne 0) {
    throw "复制地图仓库失败"
}

$sourceDatabase = Join-Path $projectRoot "app_data\database\green-circle.db"
$seedDatabase = Join-Path $seedRoot "database\green-circle.db"
$env:GREEN_CIRCLE_PACKAGE_SOURCE_DB = $sourceDatabase
$env:GREEN_CIRCLE_PACKAGE_SEED_DB = $seedDatabase
$snapshotCode = @"
import os
import sqlite3

source = sqlite3.connect(os.environ["GREEN_CIRCLE_PACKAGE_SOURCE_DB"])
target = sqlite3.connect(os.environ["GREEN_CIRCLE_PACKAGE_SEED_DB"])
with target:
    source.backup(target)
target.close()
source.close()
"@
$snapshotCode | python -
if ($LASTEXITCODE -ne 0) {
    throw "创建数据库快照失败"
}

$env:TSX_TSCONFIG_PATH = "tsconfig.electron.json"
$seedReportJson = cmd /c npx tsx scripts/maps/prepare-friend-release-seed.ts "$seedRoot"
if ($LASTEXITCODE -ne 0) {
    throw "朋友版内置数据基座整理失败"
}
$seedReport = $seedReportJson | ConvertFrom-Json
if ([int]$seedReport.retainedMapCount -ne 1) {
    throw "朋友版必须且只能保留一个内置数据基座"
}
if (-not $seedReport.verificationMapSourcePath) {
    throw "没有找到可用于朋友版真实添加验收的外部地图"
}
$env:GREEN_CIRCLE_PACKAGE_VERIFY_MAP = [string]$seedReport.verificationMapSourcePath

$mapCount = (Get-ChildItem -LiteralPath $seedMaps -Directory).Count
$builtAt = (Get-Date).ToUniversalTime().ToString("o")
@{
    productName = $productName
    version = $Version
    architecture = "Windows x64"
    parserVersion = $parserVersion
    profileSchemaVersion = $profileSchemaVersion
    seedMapCount = $mapCount
    baselineVersion = [string]$seedReport.baselineVersion
    baselineHash = [string]$seedReport.baselineHash
    gitCommit = $gitCommit
    gitBranch = $gitBranch
    gitDirty = $gitDirty
    builtAt = $builtAt
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $portableRoot "版本信息.json") -Encoding UTF8

@"
$productName

这是一个供朋友间体验的绿色循环圈地图数据小工具，由“孤独的菜鸟”制作。
用于查看地图、塔、怪物和不同地图版本的实际数据变化，闲暇研究即可。

使用方法：
1. 必须先完整解压 ZIP，不能直接在压缩包里运行。
2. 保持文件夹内容完整，双击“$productName.exe”启动。
3. 不需要安装 Node.js、Python 或数据库软件。
4. 第一次启动会初始化本机独立数据仓库，耗时可能稍长。
5. 点击“地图管理 → 一键添加地图”，选择要解析的 .w3x 地图。
6. 常见地图目录：魔兽争霸3\Warcraft III Frozen Throne\YY\maps\download
7. 添加地图时只读取并复制地图，不会修改原始 .w3x 文件。
8. 软件更新时可替换程序文件夹；个人运行数据保存在 Windows 用户目录中。
9. Windows 若提示未知发布者，可确认文件来源和 SHA-256 后选择继续运行。

说明：
- 软件内置 1 个不进入地图库的 $($seedReport.baselineVersion) 数据基座，不包含作者电脑上的历史地图列表和文件路径。
- 你自己添加的地图才会出现在地图管理、解析检查和版本选择中。
- 当前解析器版本为 $parserVersion。
- 已核实的16项复杂伤害公式详见“数据核对说明.txt”。
- 建议定期使用软件内的“备份恢复”功能保存自己的数据。
- 本工具以交流和个人研究为主。
"@ | Set-Content -LiteralPath (Join-Path $portableRoot "使用说明.txt") -Encoding UTF8
Copy-Item -LiteralPath (Join-Path $projectRoot "docs\分享包数据待核对说明.txt") -Destination (Join-Path $portableRoot "数据核对说明.txt")

$hashTargets = @(
    (Join-Path $portableRoot "$productName.exe"),
    (Join-Path $resourcesRoot "parser\green-circle-parser.exe"),
    $seedDatabase,
    (Join-Path $seedRoot "bundled-maps.json")
)
$hashTargets | ForEach-Object {
    $hash = Get-FileHash -Algorithm SHA256 -LiteralPath $_
    "{0}  {1}" -f $hash.Hash.ToLowerInvariant(), (Resolve-Path -Relative $_)
} | Set-Content -LiteralPath (Join-Path $portableRoot "关键文件SHA256.txt") -Encoding UTF8

& (Join-Path $PSScriptRoot "release-gate.ps1") `
    -Phase PackagedApp `
    -PackagedRoot $portableRoot `
    -VerificationMap ([string]$seedReport.verificationMapSourcePath) | Out-Host
if ($LASTEXITCODE -ne 0) {
    throw "朋友版成品验收未通过，已停止生成压缩包"
}

Compress-Archive -LiteralPath $portableRoot -DestinationPath $archivePath -CompressionLevel Optimal
& (Join-Path $PSScriptRoot "release-gate.ps1") -Phase Archive -ArchivePath $archivePath | Out-Host
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $archivePath -Force -ErrorAction SilentlyContinue
    throw "朋友版最终 ZIP 验收未通过，已删除无效压缩包"
}
$archiveHash = Get-FileHash -Algorithm SHA256 -LiteralPath $archivePath
"{0}  {1}" -f $archiveHash.Hash.ToLowerInvariant(), (Split-Path -Leaf $archivePath) |
    Set-Content -LiteralPath "$archivePath.sha256.txt" -Encoding UTF8

[pscustomobject]@{
    portableRoot = $portableRoot
    archivePath = $archivePath
    archiveSha256 = $archiveHash.Hash.ToLowerInvariant()
    seedMapCount = $mapCount
    baselineVersion = [string]$seedReport.baselineVersion
    parserVersion = $parserVersion
}
