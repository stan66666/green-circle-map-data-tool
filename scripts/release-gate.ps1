param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("PrePackage", "PackagedApp", "Archive")]
    [string]$Phase,
    [string]$PackagedRoot,
    [string]$VerificationMap,
    [string]$ArchivePath,
    [ValidateSet("Rolling", "FullHistory")]
    [string]$AuditMode = "Rolling",
    [switch]$AllowDirtyWorktree,
    [switch]$AllowKnownUnrelatedPythonFailures
)

$ErrorActionPreference = "Stop"
Import-Module Microsoft.PowerShell.Utility -ErrorAction Stop
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$reportRoot = Join-Path $projectRoot ".packaging\gate-reports"
$auditRoot = Join-Path $projectRoot ".packaging\audits\project-data"
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH-mm-ss-fffZ")
$reportPath = Join-Path $reportRoot "release-gate-$($Phase.ToLowerInvariant())-$timestamp.json"
$script:steps = @()
$databasePath = Join-Path $projectRoot "app_data\database\green-circle.db"
$auditModeArgument = if ($AuditMode -eq "FullHistory") { "full-history" } else { "rolling" }

New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

function Save-GateReport {
    param([bool]$Passed, [string]$FailureMessage = "")
    @{
        schemaVersion = 1
        phase = $Phase
        auditMode = $auditModeArgument
        passed = $Passed
        startedAt = $script:startedAt
        finishedAt = (Get-Date).ToUniversalTime().ToString("o")
        failureMessage = $FailureMessage
        gitState = $script:gitState
        steps = $script:steps
    } | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $reportPath -Encoding UTF8
}

function Add-GateStep {
    param([object]$Step)
    $script:steps += $Step
}

function Invoke-NativeGateStep {
    param(
        [string]$Name,
        [string]$Executable,
        [string[]]$Arguments
    )
    $started = Get-Date
    Write-Host "[发布门禁] $Name" -ForegroundColor Cyan
    & $Executable @Arguments
    $exitCode = $LASTEXITCODE
    $step = @{
        name = $Name
        exitCode = $exitCode
        durationSeconds = [Math]::Round(((Get-Date) - $started).TotalSeconds, 3)
    }
    Add-GateStep -Step $step
    if ($exitCode -ne 0) {
        throw "$Name 失败，退出码 $exitCode"
    }
}

function Invoke-NativeGateStepWithRetry {
    param(
        [string]$Name,
        [string]$Executable,
        [string[]]$Arguments,
        [int]$MaxAttempts = 3,
        [int]$DelaySeconds = 5
    )
    $started = Get-Date
    $attempts = @()
    $exitCode = 1
    for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
        $attemptStarted = Get-Date
        Write-Host "[发布门禁] $Name（尝试 $attempt/$MaxAttempts）" -ForegroundColor Cyan
        & $Executable @Arguments
        $exitCode = $LASTEXITCODE
        $attempts += @{
            attempt = $attempt
            exitCode = $exitCode
            durationSeconds = [Math]::Round(((Get-Date) - $attemptStarted).TotalSeconds, 3)
        }
        if ($exitCode -eq 0) {
            Add-GateStep -Step @{
                name = $Name
                exitCode = 0
                durationSeconds = [Math]::Round(((Get-Date) - $started).TotalSeconds, 3)
                attempts = $attempts
            }
            return
        }
        if ($attempt -lt $MaxAttempts) {
            Write-Warning "$Name 第 $attempt 次失败，$DelaySeconds 秒后重试"
            Start-Sleep -Seconds $DelaySeconds
        }
    }
    Add-GateStep -Step @{
        name = $Name
        exitCode = $exitCode
        durationSeconds = [Math]::Round(((Get-Date) - $started).TotalSeconds, 3)
        attempts = $attempts
    }
    throw "$Name 连续 $MaxAttempts 次失败，最后退出码 $exitCode"
}

function Invoke-PythonSuiteGateStep {
    param([switch]$AllowKnownFailures)
    $started = Get-Date
    Write-Host "[发布门禁] Python 全部测试" -ForegroundColor Cyan
    $pythonPath = (Get-Command python.exe -ErrorAction Stop).Source
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $pythonPath
    $startInfo.Arguments = "-m unittest discover -s tests -p test_*.py"
    $startInfo.WorkingDirectory = $projectRoot
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $startInfo.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8"
    $startInfo.StandardOutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $startInfo.StandardErrorEncoding = [System.Text.UTF8Encoding]::new($false)
    $pythonProcess = New-Object System.Diagnostics.Process
    $pythonProcess.StartInfo = $startInfo
    [void]$pythonProcess.Start()
    $stdoutTask = $pythonProcess.StandardOutput.ReadToEndAsync()
    $stderrTask = $pythonProcess.StandardError.ReadToEndAsync()
    $pythonProcess.WaitForExit()
    $exitCode = $pythonProcess.ExitCode
    $output = ($stdoutTask.GetAwaiter().GetResult() + "`n" + $stderrTask.GetAwaiter().GetResult()) -replace "`r`n?", "`n"
    $pythonProcess.Dispose()
    $output -split "`r?`n" | Where-Object { $_ } | ForEach-Object { Write-Host $_ }
    $duration = [Math]::Round(((Get-Date) - $started).TotalSeconds, 3)
    if ($exitCode -eq 0) {
        Add-GateStep -Step @{ name = "Python 全部测试"; exitCode = 0; durationSeconds = $duration }
        return
    }

    $actualTests = @([regex]::Matches($output, '(?m)^(?:ERROR|FAIL): (?<name>[^\s(]+)') |
        ForEach-Object { $_.Groups['name'].Value } | Sort-Object -Unique)
    $expectedPythonTestCount = 411
    $expectedTests = @(
        "test_motion_contract_covers_project_controls_and_state_changes",
        "test_motion_system_defines_accessible_modes_and_semantic_durations",
        "test_unified_motion_system_is_the_final_polish_layer",
        "test_smoke_test_works_from_desktop_directory",
        "test_interaction_transitions_use_shared_motion_tokens"
    )
    $expectedStyleFiles = @(
        "core-design-system.css", "fantasy-adventure-codex.css",
        "growth-tower-structure-validation.css", "minimal-graphite-utility.css",
        "source-reference-adaptation.css", "theme-final-rollout.css",
        "theme-finished-surfaces.css", "visual-direction-sample.css"
    )
    $desktopTest = "test_smoke_test_works_from_desktop_directory"
    $expectedCoreTests = @($expectedTests | Where-Object { $_ -ne $desktopTest })
    $actualCoreTests = @($actualTests | Where-Object { $_ -ne $desktopTest })
    $desktopTestObserved = $desktopTest -in $actualTests
    $exactFailureNames = $actualCoreTests.Count -eq $expectedCoreTests.Count -and
        @($expectedCoreTests | Where-Object { $_ -notin $actualCoreTests }).Count -eq 0 -and
        @($actualCoreTests | Where-Object { $_ -notin $expectedCoreTests }).Count -eq 0 -and
        ($actualTests.Count -eq $expectedCoreTests.Count -or $actualTests.Count -eq $expectedTests.Count)
    $classificationChecks = [ordered]@{
        allowKnownFailures = [bool]$AllowKnownFailures
        expectedExitCode = $exitCode -eq 1
        expectedTestCount = $output -match "(?m)^Ran $expectedPythonTestCount tests in "
        expectedFailureSummary = if ($desktopTestObserved) {
            $output -match '(?m)^FAILED \(failures=2, errors=3\)$'
        } else {
            $output -match '(?m)^FAILED \(failures=1, errors=3\)$'
        }
        exactKnownTestNames = $exactFailureNames
        expectedMissingStyleErrors = [regex]::Matches($output, 'FileNotFoundError:').Count -eq 3 -and
            $output.Contains("theme-polish.css") -and $output.Contains("interaction-motion-system.css")
        desktopFailureIsAccessDenied = -not $desktopTestObserved -or $output -match '(?i)(Access is denied\.|拒绝访问)'
        expectedTransitionViolations = @($expectedStyleFiles | Where-Object { -not $output.Contains($_) }).Count -eq 0
    }
    $knownBaselineOnly = @($classificationChecks.Values | Where-Object { -not $_ }).Count -eq 0

    if ($knownBaselineOnly) {
        Add-GateStep -Step @{
            name = "Python 全部测试"
            exitCode = $exitCode
            durationSeconds = $duration
            acceptedKnownUnrelatedFailures = $true
            totalTests = $expectedPythonTestCount
            passingTests = $expectedPythonTestCount - $actualTests.Count
            knownFailureTests = $actualTests
            warning = if ($desktopTestObserved) {
                "全量套件已运行；只发现已核实的 3 项旧主题样式测试错误、1 项主题转场断言失败和 1 项 cscript 环境访问拒绝。Comparison 相关 Python 用例需保持全通过。"
            } else {
                "全量套件已运行；桌面启动器烟测已通过，只发现已核实的 3 项旧主题样式测试错误和 1 项主题转场断言失败。Comparison 相关 Python 用例需保持全通过。"
            }
        }
        Write-Warning "全量 Python 测试有 $($actualTests.Count) 项已分类的非 Comparison 基线问题；原始退出码和测试名称已写入发布门禁报告，继续执行其余门禁。"
        return
    }

    Add-GateStep -Step @{
        name = "Python 全部测试"
        exitCode = $exitCode
        durationSeconds = $duration
        acceptedKnownUnrelatedFailures = $false
        observedFailureTests = $actualTests
        classificationChecks = $classificationChecks
    }
    throw "Python 全部测试失败，退出码 $exitCode，门禁报告已记录实际测试名"
}

function Get-GitReleaseState {
    $commit = (& git rev-parse --verify HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $commit) {
        throw "无法读取 Git 提交信息"
    }
    $branch = (& git branch --show-current).Trim()
    if ($LASTEXITCODE -ne 0) {
        throw "无法读取 Git 分支信息"
    }
    $changes = @(& git status --porcelain=v1 --untracked-files=all)
    if ($LASTEXITCODE -ne 0) {
        throw "无法检查 Git 工作区状态"
    }
    return @{
        commit = $commit
        branch = $branch
        dirty = ($changes.Count -gt 0)
        changedPathCount = $changes.Count
    }
}

$script:startedAt = (Get-Date).ToUniversalTime().ToString("o")
Push-Location $projectRoot
try {
    switch ($Phase) {
    "PrePackage" {
        if (-not (Test-Path -LiteralPath $databasePath -PathType Leaf)) {
            throw "正式数据库不存在：$databasePath"
        }
        $script:gitState = Get-GitReleaseState
        Add-GateStep -Step @{
            name = "Git 发布基线"
            commit = $script:gitState.commit
            branch = $script:gitState.branch
            dirty = $script:gitState.dirty
            changedPathCount = $script:gitState.changedPathCount
        }
        if ($script:gitState.dirty -and -not $AllowDirtyWorktree) {
            throw "Git 工作区存在 $($script:gitState.changedPathCount) 项未提交改动；请先建立 Git 基线，或明确使用 -AllowDirtyWorktree"
        }
        $databaseHashBefore = & (Join-Path $PSScriptRoot "get-shared-file-hash.ps1") -LiteralPath $databasePath
        $arguments = @("diff", "--check")
        Invoke-NativeGateStep -Name "Git 差异格式检查" -Executable "git" -Arguments $arguments
        $arguments = @("run", "typecheck")
        Invoke-NativeGateStep -Name "TypeScript 严格检查" -Executable "npm.cmd" -Arguments $arguments
        $arguments = @("test")
        Invoke-NativeGateStep -Name "新项目全部测试" -Executable "npm.cmd" -Arguments $arguments
        Invoke-PythonSuiteGateStep -AllowKnownFailures:$AllowKnownUnrelatedPythonFailures
        $arguments = @(
            "audit",
            "--audit-level=high",
            "--fetch-timeout=600000",
            "--fetch-retries=2"
        )
        Invoke-NativeGateStepWithRetry `
            -Name "高危依赖审计" `
            -Executable "npm.cmd" `
            -Arguments $arguments `
            -MaxAttempts 3 `
            -DelaySeconds 5
        $arguments = @("run", "audit:version-data", "--", "--mode", $auditModeArgument)
        Invoke-NativeGateStep -Name "版本正反向对比审计" -Executable "npm.cmd" -Arguments $arguments
        $arguments = @(
            "run", "audit:common-facts", "--",
            "--mode", $auditModeArgument,
            "--output", (Join-Path $reportRoot "common-fact-release-$timestamp.json")
        )
        Invoke-NativeGateStep -Name "公共事实版本防漏审计" -Executable "npm.cmd" -Arguments $arguments
        New-Item -ItemType Directory -Path $auditRoot -Force | Out-Null
        $arguments = @(
            "tools/audit_project_data_completeness.py", "--output-dir", $auditRoot
        )
        Invoke-NativeGateStep -Name "全项目数据完整性审计" -Executable "python" -Arguments $arguments
        $arguments = @(
            "tools/verify_release_evidence_gate.py",
            "--report", (Join-Path $auditRoot "project_data_completeness.json"),
            "--baseline", "config/release-evidence-baseline.json",
            "--version-audit", "docs/audits/version-data-integrity.json",
            "--audit-policy", "config/version-audit-policy.json",
            "--expected-audit-mode", $auditModeArgument,
            "--output", (Join-Path $reportRoot "release-evidence-$timestamp.json")
        )
        Invoke-NativeGateStep -Name "已确认证据缺口精确核对" -Executable "python" -Arguments $arguments
        $arguments = @("run", "build")
        Invoke-NativeGateStep -Name "应用完整构建" -Executable "npm.cmd" -Arguments $arguments
        $databaseHashAfter = & (Join-Path $PSScriptRoot "get-shared-file-hash.ps1") -LiteralPath $databasePath
        if ($databaseHashBefore -ne $databaseHashAfter) {
            throw "发布预检修改了正式数据库：$databaseHashBefore -> $databaseHashAfter"
        }
        Add-GateStep -Step "正式数据库只读保护：$databaseHashBefore"
        break
    }
    "PackagedApp" {
        if (-not $PackagedRoot -or -not $VerificationMap) {
            throw "PackagedApp 阶段必须提供 PackagedRoot 和 VerificationMap"
        }
        $env:GREEN_CIRCLE_PACKAGED_ROOT = [System.IO.Path]::GetFullPath($PackagedRoot)
        $env:GREEN_CIRCLE_PACKAGE_VERIFY_MAP = [System.IO.Path]::GetFullPath($VerificationMap)
        $env:TSX_TSCONFIG_PATH = "tsconfig.electron.json"
        $arguments = @(
            "tsx", "scripts/analysis/verify-packaged-add-and-compare.ts"
        )
        Invoke-NativeGateStep -Name "成品真实添加、解析和对比" -Executable "npx.cmd" -Arguments $arguments
        $arguments = @(
            "tools/verify_friend_release_package.py",
            "--root", $env:GREEN_CIRCLE_PACKAGED_ROOT,
            "--output", (Join-Path $reportRoot "packaged-layout-$timestamp.json")
        )
        Invoke-NativeGateStep -Name "成品目录、隐私与数据库核对" -Executable "python" -Arguments $arguments
        break
    }
    "Archive" {
        if (-not $ArchivePath) {
            throw "Archive 阶段必须提供 ArchivePath"
        }
        $arguments = @(
            "tools/verify_friend_release_package.py",
            "--archive", ([System.IO.Path]::GetFullPath($ArchivePath)),
            "--output", (Join-Path $reportRoot "archive-layout-$timestamp.json")
        )
        Invoke-NativeGateStep -Name "最终 ZIP 解压、CRC 与独立运行结构核对" -Executable "python" -Arguments $arguments
        break
    }
    }
    Save-GateReport -Passed $true
    Write-Host "[发布门禁] $Phase 通过；报告：$reportPath" -ForegroundColor Green
} catch {
    Save-GateReport -Passed $false -FailureMessage $_.Exception.Message
    Write-Error "发布门禁未通过：$($_.Exception.Message)；报告：$reportPath"
    exit 1
} finally {
    Pop-Location
}
