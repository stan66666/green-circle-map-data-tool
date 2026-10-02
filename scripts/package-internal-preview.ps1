param(
    [string]$OutputName = "preview-runtime"
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Import-Module (Join-Path $PSScriptRoot "StorageLifecycle.psm1") -Force
$workspace = Start-GreenCircleWorkspace -ProjectRoot $projectRoot -Purpose "build internal preview runtime"
$workspaceSucceeded = $false
try {
    $workspacePath = [System.IO.Path]::GetFullPath([string]$workspace.path)
    $workspacePrefix = $workspacePath.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    $portableRoot = [System.IO.Path]::GetFullPath((Join-Path $workspacePath $OutputName))
    if (-not $portableRoot.StartsWith($workspacePrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "预览输出路径必须位于托管 workspace 中"
    }
    & (Join-Path $PSScriptRoot "build-map-parser.ps1") -WorkspacePath ([string]$workspace.path) | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Standalone parser build failed" }
    $parserRoot = Join-Path $workspace.path "parser-build\dist\green-circle-parser"
    if (-not (Test-Path -LiteralPath (Join-Path $parserRoot "green-circle-parser.exe"))) {
        throw "Standalone parser build output is missing"
    }

    New-Item -ItemType Directory -Path $portableRoot -Force | Out-Null
    Copy-Item -Path (Join-Path $projectRoot "node_modules\electron\dist\*") -Destination $portableRoot -Recurse -Force
    Move-Item -LiteralPath (Join-Path $portableRoot "electron.exe") -Destination (Join-Path $portableRoot "绿色循环圈地图工具-内部验收版.exe")

    $resourcesRoot = Join-Path $portableRoot "resources"
    $appRoot = Join-Path $resourcesRoot "app"
    New-Item -ItemType Directory -Path $appRoot -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $projectRoot "dist") -Destination (Join-Path $appRoot "dist") -Recurse -Force
    @{
        name = "green-circle-map-manager-preview"
        productName = "绿色循环圈地图工具-内部验收版"
        version = "1.0.0-preview.1"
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
    os.environ['GREEN_CIRCLE_PACKAGE_SOURCE_MAPS'],
    os.environ['GREEN_CIRCLE_PACKAGE_SEED_MAPS'],
    dirs_exist_ok=True,
    ignore=shutil.ignore_patterns('.parse-*'),
)
"@
    $copyCode | python -
    if ($LASTEXITCODE -ne 0) { throw "Copying map warehouse failed" }

    $sourceDatabase = Join-Path $projectRoot "app_data\database\green-circle.db"
    $seedDatabase = Join-Path $seedRoot "database\green-circle.db"
    $env:GREEN_CIRCLE_PACKAGE_SOURCE_DB = $sourceDatabase
    $env:GREEN_CIRCLE_PACKAGE_SEED_DB = $seedDatabase
    $snapshotCode = @"
import os
import sqlite3
source = sqlite3.connect(os.environ['GREEN_CIRCLE_PACKAGE_SOURCE_DB'])
target = sqlite3.connect(os.environ['GREEN_CIRCLE_PACKAGE_SEED_DB'])
with target:
    source.backup(target)
target.close()
source.close()
"@
    $snapshotCode | python -
    if ($LASTEXITCODE -ne 0) { throw "Creating read-only database snapshot failed" }

    @"
绿色循环圈地图工具 - 内部验收版

1. 双击“绿色循环圈地图工具-内部验收版.exe”启动。
2. 本版本不需要安装 Node.js 或 Python。
3. 第一次启动会把当前数据仓库复制到独立的用户数据目录，可能需要等待片刻。
4. 测试版不会修改原项目目录中的数据库和地图。
5. 请重点测试：地图、成长塔、英雄塔、怪物、数据对比，以及添加新地图后的自动解析。
6. Windows 首次提示安全警告时，选择“更多信息”后运行即可。
"@ | Set-Content -LiteralPath (Join-Path $portableRoot "内部验收说明.txt") -Encoding UTF8

    $hashTargets = @(
        (Join-Path $portableRoot "绿色循环圈地图工具-内部验收版.exe"),
        (Join-Path $resourcesRoot "parser\green-circle-parser.exe"),
        $seedDatabase
    )
    $hashTargets | ForEach-Object {
        $hash = Get-FileHash -Algorithm SHA256 -LiteralPath $_
        "{0}  {1}" -f $hash.Hash.ToLowerInvariant(), (Resolve-Path -Relative $_)
    } | Set-Content -LiteralPath (Join-Path $portableRoot "SHA256.txt") -Encoding ASCII

    $workspaceSucceeded = $true
    [pscustomobject]@{ previewRuntimeRetired = $true; parserVersion = (Get-Content -LiteralPath (Join-Path $parserRoot "build-info.json") -Raw -Encoding UTF8 | ConvertFrom-Json).parserVersion }
} finally {
    $state = if ($workspaceSucceeded) { "success" } else { "failure" }
    Complete-GreenCircleWorkspace -ProjectRoot $projectRoot -Workspace $workspace -State $state
}
