param(
    [string]$Version = "",
    [string]$OutputRoot = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'AI测试分享包'),
    [switch]$AllowDirtyWorktree,
    [string]$StableFinalReceipt = "",
    [string]$FinalCloseoutReceipt = "",
    [string]$VerificationMap = "",
    [string]$BaselineVerificationMap = ""
)

$ErrorActionPreference = "Stop"
if (-not $FinalCloseoutReceipt) { throw "普通分享包必须提供 -FinalCloseoutReceipt；先完成最终发布 Gate" }
if (-not $VerificationMap -or -not $BaselineVerificationMap) { throw "必须指定两张真实验收地图；地图仅供隔离验收，不进入分享包" }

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
if ($gitDirty) { throw "普通分享包只允许干净的已提交源码；AllowDirtyWorktree 不能绕过此规则" }
$remoteCommit = (& git -C $projectRoot ls-remote origin ("refs/heads/" + $gitBranch))
if ($LASTEXITCODE -ne 0 -or -not $remoteCommit -or ($remoteCommit -split "\s+")[0] -ne $gitCommit) { throw "分享包来源必须已 push，且 origin 当前分支与 HEAD 一致" }
$outputBase = [System.IO.Path]::GetFullPath($(if ([System.IO.Path]::IsPathRooted($OutputRoot)) { $OutputRoot } else { Join-Path $projectRoot $OutputRoot }))
$deliveryRoot = [System.IO.Path]::GetFullPath((Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'AI测试分享包'))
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

if (-not ($outputBase.Equals($deliveryRoot, [System.StringComparison]::OrdinalIgnoreCase) -or $outputBase.StartsWith($deliveryRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase))) {
    throw "交付的测试包、文件夹和分享包必须位于文档中的 AI测试分享包目录内"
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
    -StableFinalReceipt $StableFinalReceipt `
    -FinalCloseoutReceipt $FinalCloseoutReceipt | Out-Host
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
    (Join-Path $parserRoot "green-circle-parser.exe")
)
foreach ($requiredPath in $requiredPaths) {
    if (-not (Test-Path -LiteralPath $requiredPath)) {
        throw "缺少打包必需文件：$requiredPath"
    }
}

New-Item -ItemType Directory -Path $outputBase -Force | Out-Null
New-Item -ItemType Directory -Path $portableRoot -Force | Out-Null
# Assemble only upstream Electron runtime files and locales; never copy project data.
$electronRuntime = Join-Path $projectRoot "node_modules\electron\dist"
Get-ChildItem -LiteralPath $electronRuntime -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $portableRoot
}
Copy-Item -LiteralPath (Join-Path $electronRuntime "locales") -Destination $portableRoot -Recurse
Move-Item -LiteralPath (Join-Path $portableRoot "electron.exe") -Destination (Join-Path $portableRoot "$productName.exe")

$resourcesRoot = Join-Path $portableRoot "resources"
$appRoot = Join-Path $resourcesRoot "app"
New-Item -ItemType Directory -Path $appRoot -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $appRoot "dist\electron") -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot "dist\renderer") -Destination (Join-Path $appRoot "dist\renderer") -Recurse
Get-ChildItem -LiteralPath (Join-Path $projectRoot "dist\electron") -File |
    Where-Object { $_.Extension -in @(".js", ".cjs") } |
    ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $appRoot "dist\electron") }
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
& node (Join-Path $PSScriptRoot 'verify-public-boundary.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Public build boundary verification failed' }
& node (Join-Path $PSScriptRoot 'package-runtime-contracts.mjs') (Join-Path $resourcesRoot 'runtime-contracts')
if ($LASTEXITCODE -ne 0) { throw 'Runtime dependency packaging failed' }

# No seed-app-data, DB, maps, backups, evidence or development archives.
$mapCount = 0
$builtAt = (Get-Date).ToUniversalTime().ToString("o")
@{
    productName = $productName
    version = $Version
    architecture = "Windows x64"
    parserVersion = $parserVersion
    profileSchemaVersion = $profileSchemaVersion
    seedMapCount = $mapCount
    dataBaselineIncluded = $false
    initialDatabase = "user-created schema via existing migrations"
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
- 本分享包不包含作者的数据库、地图、备份、快照或审计资料。
- 首次启动通过已有 schema / migration 创建你自己的空数据库；请自行添加地图。
- 新版使用独立用户数据目录，不自动读取旧版自带的地图；旧目录保留原样。
- 自己导入的地图会在退出、重启和以后升级后保留。
- 你自己添加的地图才会出现在地图管理、解析检查和版本选择中。
- 当前解析器版本为 $parserVersion。
- 建议定期使用软件内的“备份恢复”功能保存自己的数据。
- 本工具以交流和个人研究为主。
"@ | Set-Content -LiteralPath (Join-Path $portableRoot "使用说明.txt") -Encoding UTF8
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
    $rendererStyle.FullName
)
$hashTargets | ForEach-Object {
    $hash = Get-FileHash -Algorithm SHA256 -LiteralPath $_
    $relativePath = $_.Substring($portableRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar).Length).TrimStart([System.IO.Path]::DirectorySeparatorChar)
    "{0}  {1}" -f $hash.Hash.ToLowerInvariant(), $relativePath
} | Set-Content -LiteralPath (Join-Path $portableRoot "关键文件SHA256.txt") -Encoding UTF8

Write-FriendReleaseArchive -SourceDirectory $portableRoot -DestinationPath $archivePath -ArchiveRootName $portableName
& (Join-Path $PSScriptRoot "release-gate.ps1") -Phase Archive -ArchivePath $archivePath | Out-Host
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $archivePath -Force -ErrorAction SilentlyContinue
    throw "朋友版最终 ZIP 验收未通过，已删除无效压缩包"
}
# Exercise the actual extracted ZIP, rather than only its assembly directory.
$unpackedRoot = Join-Path $workspace.path "release-unpacked"
$env:GREEN_CIRCLE_VERIFY_ZIP = [System.IO.Path]::GetFullPath($archivePath)
$env:GREEN_CIRCLE_VERIFY_TARGET = [System.IO.Path]::GetFullPath($unpackedRoot)
$extractCode = @'
import os, zipfile
with zipfile.ZipFile(os.environ["GREEN_CIRCLE_VERIFY_ZIP"]) as archive:
    archive.extractall("\\\\?\\" + os.environ["GREEN_CIRCLE_VERIFY_TARGET"])
'@
try {
    $extractCode | python -
    if ($LASTEXITCODE -ne 0) { throw "最终 ZIP 解压失败" }
    & (Join-Path $PSScriptRoot "release-gate.ps1") `
        -Phase PackagedApp `
        -PackagedRoot (Join-Path $unpackedRoot $portableName) `
        -VerificationMap $VerificationMap `
        -BaselineVerificationMap $BaselineVerificationMap | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "最终 ZIP 解压后的真实运行验收失败" }
} catch {
    Remove-Item -LiteralPath $archivePath -Force -ErrorAction SilentlyContinue
    throw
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
    dataBaselineIncluded = $false
    packagingRuleVersion = 1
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
    dataBaselineIncluded = $false
    parserVersion = $parserVersion
}
} finally {
    $state = if ($workspaceSucceeded) { "success" } else { "failure" }
    Complete-GreenCircleWorkspace -ProjectRoot $projectRoot -Workspace $workspace -State $state
}
