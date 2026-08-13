[CmdletBinding()]
param(
    [string]$ProjectRoot,
    [ValidateRange(1, 20)]
    [int]$KeepReleaseCount = 2,
    [switch]$Execute
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($ProjectRoot)) {
    $ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
}

function Get-NormalizedPath {
    param([Parameter(Mandatory = $true)][string]$Path)
    return [System.IO.Path]::GetFullPath($Path).TrimEnd('\')
}

function Assert-SafeProjectRoot {
    param([Parameter(Mandatory = $true)][string]$Root)

    if (-not (Test-Path -LiteralPath (Join-Path $Root 'package.json') -PathType Leaf)) {
        throw "拒绝清理：项目根目录缺少 package.json：$Root"
    }
    if (-not (Test-Path -LiteralPath (Join-Path $Root 'src') -PathType Container)) {
        throw "拒绝清理：项目根目录缺少 src：$Root"
    }
}

function Assert-SafeCandidate {
    param(
        [Parameter(Mandatory = $true)][string]$Root,
        [Parameter(Mandatory = $true)][string]$Candidate
    )

    $normalizedRoot = Get-NormalizedPath $Root
    $normalizedCandidate = Get-NormalizedPath $Candidate
    $rootPrefix = $normalizedRoot + [System.IO.Path]::DirectorySeparatorChar

    if ($normalizedCandidate -eq $normalizedRoot -or
        -not $normalizedCandidate.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "拒绝清理项目范围外路径：$normalizedCandidate"
    }

    $protectedRoots = @(
        'app_data',
        'data',
        'docs',
        'maps_inbox',
        'src',
        'tools'
    ) | ForEach-Object { Get-NormalizedPath (Join-Path $normalizedRoot $_) }

    foreach ($protectedRoot in $protectedRoots) {
        if ($normalizedCandidate -eq $protectedRoot -or
            $normalizedCandidate.StartsWith($protectedRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "拒绝清理受保护路径：$normalizedCandidate"
        }
    }
}

function Get-PathSize {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path)) {
        return [int64]0
    }

    $item = Get-Item -LiteralPath $Path -Force
    if (-not $item.PSIsContainer) {
        return [int64]$item.Length
    }

    $total = (Get-ChildItem -LiteralPath $Path -File -Recurse -Force -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum).Sum
    if ($null -eq $total) {
        return [int64]0
    }
    return [int64]$total
}

function Add-Candidate {
    param(
        [Parameter(Mandatory = $true)][AllowEmptyCollection()][System.Collections.Generic.List[object]]$Candidates,
        [Parameter(Mandatory = $true)][string]$Root,
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Reason
    )

    if (-not (Test-Path -LiteralPath $Path)) {
        return
    }
    Assert-SafeCandidate -Root $Root -Candidate $Path
    $normalizedPath = Get-NormalizedPath $Path
    if ($Candidates.Path -contains $normalizedPath) {
        return
    }
    $Candidates.Add([pscustomobject]@{
        Path = $normalizedPath
        Reason = $Reason
        Bytes = Get-PathSize $normalizedPath
    }) | Out-Null
}

$root = Get-NormalizedPath $ProjectRoot
Assert-SafeProjectRoot $root

$candidates = [System.Collections.Generic.List[object]]::new()
$keptReleases = [System.Collections.Generic.List[string]]::new()

Get-ChildItem -LiteralPath $root -Force -Filter '.tmp*' -ErrorAction SilentlyContinue | ForEach-Object {
    Add-Candidate -Candidates $candidates -Root $root -Path $_.FullName -Reason '项目根目录临时产物'
}

$packagingRoot = Join-Path $root '.packaging'
if (Test-Path -LiteralPath $packagingRoot -PathType Container) {
    $disposablePatterns = @(
        'parser-build',
        'parser-current-smoke-*',
        'parser-dist',
        'parser-runtime-tools',
        'parser-runtime-smoke-*',
        'parser-smoke',
        'parser-smoke-*',
        'portable',
        'release-zip-smoke-*',
        'smoke',
        'spec',
        'startup-fk-diagnostic-*',
        '*-diagnostic.json'
    )

    foreach ($pattern in $disposablePatterns) {
        Get-ChildItem -LiteralPath $packagingRoot -Force -Filter $pattern -ErrorAction SilentlyContinue | ForEach-Object {
            Add-Candidate -Candidates $candidates -Root $root -Path $_.FullName -Reason '可重新生成的打包或诊断产物'
        }
    }

    $releaseRoot = Join-Path $packagingRoot 'release'
    if (Test-Path -LiteralPath $releaseRoot -PathType Container) {
        @('*smoke*.png', 'smoke-extracted-path.txt') | ForEach-Object {
            Get-ChildItem -LiteralPath $releaseRoot -File -Force -Filter $_ -ErrorAction SilentlyContinue | ForEach-Object {
                Add-Candidate -Candidates $candidates -Root $root -Path $_.FullName -Reason '可重新生成的发布验收产物'
            }
        }

        $releaseGroups = @{}
        Get-ChildItem -LiteralPath $releaseRoot -Force | ForEach-Object {
            if ($_.Name -match '^无聊的小工具-v(?<version>\d+\.\d+\.\d+)-Windows-x64(?:\.zip(?:\.sha256\.txt)?)?$') {
                $versionText = $Matches.version
                if (-not $releaseGroups.ContainsKey($versionText)) {
                    $releaseGroups[$versionText] = [System.Collections.Generic.List[string]]::new()
                }
                $releaseGroups[$versionText].Add($_.FullName) | Out-Null
            }
        }

        $versions = $releaseGroups.Keys |
            ForEach-Object { [pscustomobject]@{ Text = $_; Version = [version]$_ } } |
            Sort-Object -Property Version -Descending

        $versions | Select-Object -First $KeepReleaseCount | ForEach-Object {
            $keptReleases.Add($_.Text) | Out-Null
        }

        $versions | Select-Object -Skip $KeepReleaseCount | ForEach-Object {
            foreach ($releasePath in $releaseGroups[$_.Text]) {
                Add-Candidate -Candidates $candidates -Root $root -Path $releasePath -Reason "过期分享包 v$($_.Text)"
            }
        }
    }
}

$orderedCandidates = @($candidates | Sort-Object -Property Path -Unique)
$totalBytes = [int64](($orderedCandidates | Measure-Object -Property Bytes -Sum).Sum)
$mode = if ($Execute) { 'execute' } else { 'preview' }
$results = [System.Collections.Generic.List[object]]::new()

Write-Host "项目安全清理：$mode"
Write-Host "项目目录：$root"
Write-Host "保留发布版本：$($keptReleases -join ', ')"
if ($orderedCandidates.Count -eq 0) {
    Write-Host '没有发现可清理项目。'
} else {
    $orderedCandidates |
        Select-Object @{Name='大小(MB)';Expression={[Math]::Round($_.Bytes / 1MB, 2)}}, Reason, Path |
        Format-Table -AutoSize
    Write-Host ("合计：{0} 项，{1:N2} MB" -f $orderedCandidates.Count, ($totalBytes / 1MB))
}

if ($Execute) {
    foreach ($candidate in $orderedCandidates) {
        try {
            Assert-SafeCandidate -Root $root -Candidate $candidate.Path
            Remove-Item -LiteralPath $candidate.Path -Recurse -Force
            $results.Add([pscustomobject]@{ Path = $candidate.Path; Status = 'deleted'; Error = $null }) | Out-Null
        } catch {
            $results.Add([pscustomobject]@{ Path = $candidate.Path; Status = 'failed'; Error = $_.Exception.Message }) | Out-Null
        }
    }
} else {
    foreach ($candidate in $orderedCandidates) {
        $results.Add([pscustomobject]@{ Path = $candidate.Path; Status = 'preview'; Error = $null }) | Out-Null
    }
}

$logDirectory = Join-Path $root 'app_data\logs'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$logPath = Join-Path $logDirectory "project-cleanup-$timestamp.json"
$report = [ordered]@{
    generatedAt = (Get-Date).ToString('o')
    mode = $mode
    projectRoot = $root
    keepReleaseCount = $KeepReleaseCount
    keptReleases = @($keptReleases)
    candidateCount = $orderedCandidates.Count
    candidateBytes = $totalBytes
    results = @($results)
}
$json = $report | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($logPath, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "清理日志：$logPath"

$failures = @($results | Where-Object { $_.Status -eq 'failed' })
if ($failures.Count -gt 0) {
    throw "清理未完整完成，共 $($failures.Count) 项失败；详情见日志。"
}
