param(
    [string]$OutputRoot = ".packaging\portable"
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$outputBase = [System.IO.Path]::GetFullPath((Join-Path $projectRoot $OutputRoot))
$portableRoot = Join-Path $outputBase "绿色循环圈地图工具-内部验收版"
$parserRoot = Join-Path $projectRoot ".packaging\parser-dist\green-circle-parser"

if (-not $outputBase.StartsWith([System.IO.Path]::GetFullPath((Join-Path $projectRoot ".packaging")), [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "输出目录必须位于项目 .packaging 目录内"
}
if (-not (Test-Path (Join-Path $parserRoot "green-circle-parser.exe"))) {
    throw "缺少独立地图解析器，请先完成 PyInstaller 构建"
}
if (Test-Path $portableRoot) {
    Remove-Item -LiteralPath $portableRoot -Recurse -Force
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
source = sqlite3.connect(os.environ['GREEN_CIRCLE_PACKAGE_SOURCE_DB'])
target = sqlite3.connect(os.environ['GREEN_CIRCLE_PACKAGE_SEED_DB'])
with target:
    source.backup(target)
target.close()
source.close()
"@
$snapshotCode | python -
if ($LASTEXITCODE -ne 0) {
    throw "创建只读数据库快照失败"
}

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

Write-Output $portableRoot

