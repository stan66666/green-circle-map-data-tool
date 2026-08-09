# 选择一个 .w3x/.w3m 地图，复制到 maps_inbox，供 import_map.py 导入。
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Inbox = Join-Path $Root "maps_inbox"
New-Item -ItemType Directory -Force -Path $Inbox | Out-Null

Add-Type -AssemblyName System.Windows.Forms

$Dialog = New-Object System.Windows.Forms.OpenFileDialog
$Dialog.Title = "选择绿色循环圈外传地图"
$Dialog.Filter = "魔兽地图 (*.w3x;*.w3m)|*.w3x;*.w3m"
$Dialog.Multiselect = $false

if ($Dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
    Write-Host "已取消选择地图。"
    exit 2
}

$Source = $Dialog.FileName
$FileName = [System.IO.Path]::GetFileName($Source)
$BaseName = [System.IO.Path]::GetFileNameWithoutExtension($FileName)
$Extension = [System.IO.Path]::GetExtension($FileName)
$Target = Join-Path $Inbox $FileName

$Index = 2
while (Test-Path -LiteralPath $Target) {
    $Target = Join-Path $Inbox ("{0}_{1}{2}" -f $BaseName, $Index, $Extension)
    $Index += 1
}

Copy-Item -LiteralPath $Source -Destination $Target
Write-Host "已复制地图到: $Target"
