Set-StrictMode -Version Latest

function Start-GreenCircleWorkspace {
    param(
        [Parameter(Mandatory = $true)][string]$ProjectRoot,
        [Parameter(Mandatory = $true)][string]$Purpose,
        [string]$WorkspaceId = ""
    )
    $cli = Join-Path $ProjectRoot "tools\storage_lifecycle.py"
    $arguments = @($cli, "--project-root", $ProjectRoot, "begin", "--purpose", $Purpose)
    if ($WorkspaceId) { $arguments += @("--id", $WorkspaceId) }
    $raw = & python @arguments
    if ($LASTEXITCODE -ne 0) { throw "无法创建托管临时 workspace" }
    $created = (($raw -join "`n") | ConvertFrom-Json)
    $workspaceId = [string]$created.workspaceId
    if ($workspaceId -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$') { throw "生命周期 CLI 返回了无效 workspace id" }
    $directory = Join-Path (Join-Path $ProjectRoot ".packaging\work\managed") $workspaceId
    return [pscustomobject]@{ workspaceId = $workspaceId; directory = $directory; path = (Join-Path $directory "data") }
}

function Complete-GreenCircleWorkspace {
    param(
        [Parameter(Mandatory = $true)][string]$ProjectRoot,
        [Parameter(Mandatory = $true)]$Workspace,
        [Parameter(Mandatory = $true)][ValidateSet("success", "failure")][string]$State
    )
    $cli = Join-Path $ProjectRoot "tools\storage_lifecycle.py"
    & python $cli --project-root $ProjectRoot finish --id ([string]$Workspace.workspaceId) --state $State | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "无法结束托管 workspace：$($Workspace.workspaceId)" }
}

function Assert-GreenCircleWorkspacePath {
    param(
        [Parameter(Mandatory = $true)][string]$ProjectRoot,
        [Parameter(Mandatory = $true)][string]$WorkspacePath
    )
    $root = [System.IO.Path]::GetFullPath($ProjectRoot)
    $data = [System.IO.Path]::GetFullPath($WorkspacePath)
    $managedRoot = [System.IO.Path]::GetFullPath((Join-Path $root ".packaging\work\managed"))
    $workspaceId = Split-Path -Leaf (Split-Path -Parent $data)
    $expected = [System.IO.Path]::GetFullPath((Join-Path (Join-Path $managedRoot $workspaceId) "data"))
    if (-not [string]::Equals($data, $expected, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "WorkspacePath 必须指向 .packaging/work/managed/<id>/data"
    }
    $markerPath = Join-Path (Split-Path -Parent $data) ".lifecycle.json"
    if (-not (Test-Path -LiteralPath $markerPath -PathType Leaf)) { throw "Workspace marker 不存在" }
    $marker = Get-Content -LiteralPath $markerPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($marker.workspaceId -ne $workspaceId -or $marker.kind -ne "TEMP" -or $marker.state -ne "running") {
        throw "Workspace marker 不是 running TEMP"
    }
    return [pscustomobject]@{ WorkspaceId = $workspaceId; Path = $data }
}

Export-ModuleMember -Function Start-GreenCircleWorkspace, Complete-GreenCircleWorkspace, Assert-GreenCircleWorkspacePath
