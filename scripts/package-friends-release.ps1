param(
    [string]$Version = "",
    [string]$OutputRoot = ".packaging\release",
    [switch]$AllowDirtyWorktree,
    [string]$StableFinalReceipt = ""
)

$ErrorActionPreference = "Stop"

function Write-FriendReleaseArchive {
    param(
        [Parameter(Mandatory = $true)][string]$SourceDirectory,
        [Parameter(Mandatory = $true)][string]$DestinationPath,
        [Parameter(Mandatory = $true)][string]$ArchiveRootName
    )

    $env:GREEN_CIRCLE_ZIP_SOURCE = [System.IO.Path]::GetFullPath($SourceDirectory)
    $env:GREEN_CIRCLE_ZIP_DESTINATION = [System.IO.Path]::GetFullPath($DestinationPath)
    $env:GREEN_CIRCLE_ZIP_ROOT_NAME = $ArchiveRootName
    $archiveCode = @"
import json
import os
import stat
import zipfile

source_root = os.path.abspath(os.environ["GREEN_CIRCLE_ZIP_SOURCE"])
destination = os.path.abspath(os.environ["GREEN_CIRCLE_ZIP_DESTINATION"])
archive_root = os.environ["GREEN_CIRCLE_ZIP_ROOT_NAME"].replace("\\", "/").strip("/")
if os.name == "nt":
    source_root = "\\\\?\\" + source_root
    destination = "\\\\?\\" + destination

reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
entry_count = 0
try:
    with zipfile.ZipFile(
        destination,
        mode="w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=6,
        allowZip64=True,
    ) as archive:
        for current, directories, filenames in os.walk(source_root, topdown=True, followlinks=False):
            directories.sort()
            filenames.sort()
            for name in list(directories):
                item_path = os.path.join(current, name)
                item_stat = os.stat(item_path, follow_symlinks=False)
                if getattr(item_stat, "st_file_attributes", 0) & reparse_flag:
                    raise RuntimeError("release staging contains a reparse directory: " + name)
            relative_directory = os.path.relpath(current, source_root)
            relative_directory = "" if relative_directory == os.curdir else relative_directory.replace(os.sep, "/")
            entry_directory = archive_root if not relative_directory else archive_root + "/" + relative_directory
            for name in filenames:
                source_path = os.path.join(current, name)
                item_stat = os.stat(source_path, follow_symlinks=False)
                if not stat.S_ISREG(item_stat.st_mode) or getattr(item_stat, "st_file_attributes", 0) & reparse_flag:
                    raise RuntimeError("release staging contains a non-regular file: " + name)
                archive.write(source_path, entry_directory + "/" + name)
                entry_count += 1
except BaseException:
    try:
        os.unlink(destination)
    except FileNotFoundError:
        pass
    raise

print(json.dumps({"entryCount": entry_count, "archiveBytes": os.path.getsize(destination)}))
"@
    $result = $archiveCode | python -
    if ($LASTEXITCODE -ne 0) {
        throw "朋友版 ZIP 创建失败"
    }
    $result | Out-Host
}

Import-Module Microsoft.PowerShell.Utility -ErrorAction Stop
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Import-Module (Join-Path $PSScriptRoot "StorageLifecycle.psm1") -Force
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
$portableRoot = ""
$archivePath = Join-Path $outputBase "$portableName.zip"
$parserRoot = ""
$releaseMetadataPath = Join-Path $outputBase "$portableName.release.json"
$releaseNotesSource = Join-Path $projectRoot "docs\changes\v$Version.md"
$parserConfig = Get-Content -LiteralPath (Join-Path $projectRoot "config\map-parser.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$parserVersion = [string]$parserConfig.parserVersion
$profileSchemaVersion = [int]$parserConfig.profileSchemaVersion

if (-not $outputBase.StartsWith($packagingRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "输出目录必须位于项目 .packaging 目录内"
}
if ((Test-Path -LiteralPath $archivePath) -or (Test-Path -LiteralPath "$archivePath.sha256.txt") -or (Test-Path -LiteralPath $releaseMetadataPath)) {
    throw "此版本的 ZIP、SHA 或 metadata 已存在；发布脚本不会覆盖正式 release 工件：$archivePath"
}
if (-not (Test-Path -LiteralPath $releaseNotesSource -PathType Leaf)) {
    throw "缺少此版本的用户更新说明：$releaseNotesSource"
}

& (Join-Path $PSScriptRoot "release-gate.ps1") `
    -Phase PrePackage `
    -AllowDirtyWorktree:$AllowDirtyWorktree `
    -StableFinalReceipt $StableFinalReceipt | Out-Host
if ($LASTEXITCODE -ne 0) {
    throw "分享包发布预检未通过，已停止打包"
}

$workspace = Start-GreenCircleWorkspace -ProjectRoot $projectRoot -Purpose "build and validate friends release runtime" -WorkspaceId ("pkg-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$workspaceSucceeded = $false
try {
& (Join-Path $PSScriptRoot "build-map-parser.ps1") -WorkspacePath ([string]$workspace.path) | Out-Host
if ($LASTEXITCODE -ne 0) { throw "独立地图解析器构建失败，已停止打包" }
$parserRoot = Join-Path $workspace.path "parser-build\dist\green-circle-parser"
$portableRoot = Join-Path $workspace.path "r"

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
New-Item -ItemType Directory -Path $portableRoot -Force | Out-Null
Copy-Item -Path (Join-Path $projectRoot "node_modules\electron\dist\*") -Destination $portableRoot -Recurse -Force
Move-Item -LiteralPath (Join-Path $portableRoot "electron.exe") -Destination (Join-Path $portableRoot "$productName.exe")

$resourcesRoot = Join-Path $portableRoot "resources"
$appRoot = Join-Path $resourcesRoot "app"
New-Item -ItemType Directory -Path $appRoot -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot "dist") -Destination (Join-Path $appRoot "dist") -Recurse -Force
$electronBuildRoot = Join-Path $appRoot "dist\electron"
$comparisonWorkerPath = Join-Path $electronBuildRoot "comparison-worker.js"
$comparisonWorkerSource = Get-Content -LiteralPath $comparisonWorkerPath -Raw -Encoding UTF8
$comparisonReferences = @([regex]::Matches(
    $comparisonWorkerSource,
    '\./(?<name>comparison-service-[A-Za-z0-9_-]+\.js)'
) | ForEach-Object { $_.Groups['name'].Value } | Sort-Object -Unique)
if ($comparisonReferences.Count -ne 1) {
    throw "Comparison worker 必须且只能引用一个 service bundle，实际为 $($comparisonReferences.Count)"
}
$referencedComparisonPath = Join-Path $electronBuildRoot $comparisonReferences[0]
if (-not (Test-Path -LiteralPath $referencedComparisonPath -PathType Leaf)) {
    throw "Comparison worker 引用的构建 bundle 不存在：$($comparisonReferences[0])"
}
Get-ChildItem -LiteralPath $electronBuildRoot -Filter "comparison-service-*.js" -File |
    Where-Object { $_.Name -ne $comparisonReferences[0] } |
    ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Force
        $staleMap = "$($_.FullName).map"
        if (Test-Path -LiteralPath $staleMap -PathType Leaf) {
            Remove-Item -LiteralPath $staleMap -Force
        }
    }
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

source_maps = os.path.abspath(os.environ["GREEN_CIRCLE_PACKAGE_SOURCE_MAPS"])
seed_maps = os.path.abspath(os.environ["GREEN_CIRCLE_PACKAGE_SEED_MAPS"])
if os.name == "nt":
    seed_maps = "\\\\?\\" + seed_maps

shutil.copytree(
    source_maps,
    seed_maps,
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
from pathlib import Path

source = sqlite3.connect(Path(os.environ["GREEN_CIRCLE_PACKAGE_SOURCE_DB"]).resolve().as_uri() + "?mode=ro", uri=True)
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
if ($StableFinalReceipt) {
    & python (Join-Path $PSScriptRoot "analysis\refresh-stable-package-seed.py") $seedRoot (Join-Path $resourcesRoot "parser\green-circle-parser.exe")
    if ($LASTEXITCODE -ne 0) { throw "稳定分享包基座身份刷新失败" }
}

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
Copy-Item -LiteralPath $releaseNotesSource -Destination (Join-Path $portableRoot "版本更新说明.txt")

$comparisonBundle = @(Get-ChildItem -LiteralPath (Join-Path $appRoot "dist\electron") -Filter "comparison-service-*.js" -File)
$rendererScripts = @(Get-ChildItem -LiteralPath (Join-Path $appRoot "dist\renderer\assets") -Filter "index-*.js" -File)
$rendererStyles = @(Get-ChildItem -LiteralPath (Join-Path $appRoot "dist\renderer\assets") -Filter "index-*.css" -File)
if ($comparisonBundle.Count -ne 1 -or $rendererScripts.Count -ne 1 -or $rendererStyles.Count -ne 1) {
    throw "打包运行时的 Comparison / renderer 构建入口数量异常：comparison=$($comparisonBundle.Count), rendererJs=$($rendererScripts.Count), rendererCss=$($rendererStyles.Count)"
}
$comparisonBundle = $comparisonBundle[0]
$rendererScript = $rendererScripts[0]
$rendererStyle = $rendererStyles[0]

$hashTargets = @(
    (Join-Path $portableRoot "$productName.exe"),
    (Join-Path $resourcesRoot "parser\green-circle-parser.exe"),
    (Join-Path $appRoot "dist\electron\comparison-worker.js"),
    $comparisonBundle.FullName,
    (Join-Path $appRoot "dist\renderer\index.html"),
    $rendererScript.FullName,
    $rendererStyle.FullName,
    $seedDatabase,
    (Join-Path $seedRoot "bundled-maps.json")
)
$hashTargets | ForEach-Object {
    $hash = Get-FileHash -Algorithm SHA256 -LiteralPath $_
    $relativePath = $_.Substring($portableRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar).Length).TrimStart([System.IO.Path]::DirectorySeparatorChar)
    "{0}  {1}" -f $hash.Hash.ToLowerInvariant(), $relativePath
} | Set-Content -LiteralPath (Join-Path $portableRoot "关键文件SHA256.txt") -Encoding UTF8

& (Join-Path $PSScriptRoot "release-gate.ps1") `
    -Phase PackagedApp `
    -PackagedRoot $portableRoot `
    -VerificationMap ([string]$seedReport.verificationMapSourcePath) | Out-Host
if ($LASTEXITCODE -ne 0) {
    throw "朋友版成品验收未通过，已停止生成压缩包"
}

Write-FriendReleaseArchive -SourceDirectory $portableRoot -DestinationPath $archivePath -ArchiveRootName $portableName
& (Join-Path $PSScriptRoot "release-gate.ps1") -Phase Archive -ArchivePath $archivePath | Out-Host
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $archivePath -Force -ErrorAction SilentlyContinue
    throw "朋友版最终 ZIP 验收未通过，已删除无效压缩包"
}
$archiveHash = Get-FileHash -Algorithm SHA256 -LiteralPath $archivePath
"{0}  {1}" -f $archiveHash.Hash.ToLowerInvariant(), (Split-Path -Leaf $archivePath) |
    Set-Content -LiteralPath "$archivePath.sha256.txt" -Encoding UTF8

@{
    schemaVersion = 1
    productName = $productName
    version = $Version
    architecture = "Windows x64"
    archive = (Split-Path -Leaf $archivePath)
    archiveBytes = (Get-Item -LiteralPath $archivePath).Length
    archiveSha256 = $archiveHash.Hash.ToLowerInvariant()
    parserVersion = $parserVersion
    profileSchemaVersion = $profileSchemaVersion
    gitCommit = $gitCommit
    gitBranch = $gitBranch
    gitDirty = $gitDirty
    comparisonWorkerSha256 = (Get-FileHash -LiteralPath (Join-Path $appRoot "dist\electron\comparison-worker.js") -Algorithm SHA256).Hash.ToLowerInvariant()
    comparisonServiceBundle = $comparisonBundle.Name
    comparisonServiceBundleSha256 = (Get-FileHash -LiteralPath $comparisonBundle.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    rendererIndexSha256 = (Get-FileHash -LiteralPath (Join-Path $appRoot "dist\renderer\index.html") -Algorithm SHA256).Hash.ToLowerInvariant()
    rendererScript = $rendererScript.Name
    rendererScriptSha256 = (Get-FileHash -LiteralPath $rendererScript.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    rendererStyle = $rendererStyle.Name
    rendererStyleSha256 = (Get-FileHash -LiteralPath $rendererStyle.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    builtAt = (Get-Date).ToUniversalTime().ToString("o")
} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $releaseMetadataPath -Encoding UTF8

$workspaceSucceeded = $true

[pscustomobject]@{
    portableRuntimeRetired = $true
    archivePath = $archivePath
    archiveSha256 = $archiveHash.Hash.ToLowerInvariant()
    releaseMetadataPath = $releaseMetadataPath
    seedMapCount = $mapCount
    baselineVersion = [string]$seedReport.baselineVersion
    parserVersion = $parserVersion
}
} finally {
    $state = if ($workspaceSucceeded) { "success" } else { "failure" }
    Complete-GreenCircleWorkspace -ProjectRoot $projectRoot -Workspace $workspace -State $state
}
