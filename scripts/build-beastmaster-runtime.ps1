$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
Push-Location $taskRoot
try {
    & node_modules/.bin/tsx scripts/build-beastmaster-runtime.ts
    if ($LASTEXITCODE -ne 0) { throw 'Beastmaster payload build failed' }
    $taskVcvars = 'C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvarsall.bat'
    if (!(Test-Path -LiteralPath $taskVcvars)) { throw 'x86 MSVC build tools unavailable' }
    $taskBuild = Join-Path $taskRoot 'tmp\beastmaster-native-build'
    $taskNative = Join-Path $taskRoot 'native\beastmaster'
    $taskOutput = Join-Path $taskRoot 'dist\native\beastmaster'
    $taskBatch = Join-Path $taskBuild 'compile.cmd'
    $taskCommands = @"
@echo off
set "BMSL_ROOT=%CD%"
call "$taskVcvars" x86 >nul
if errorlevel 1 exit /b 1
cd /d "%BMSL_ROOT%\tmp\beastmaster-native-build"
cl /nologo /std:c++20 /W4 /WX /MT /EHsc /Od /Oy- /DUNICODE /D_UNICODE /I"." /LD "..\..\native\beastmaster\bridge.cpp" /Fe:"..\..\dist\native\beastmaster\beastmaster-bridge.dll" /link advapi32.lib
if errorlevel 1 exit /b 1
cl /nologo /std:c++20 /W4 /WX /MT /EHsc /Od /Oy- /DUNICODE /D_UNICODE /I"." "..\..\native\beastmaster\controller.cpp" /Fe:"..\..\dist\native\beastmaster\beastmaster-controller.exe" /link advapi32.lib
if errorlevel 1 exit /b 1
"..\..\dist\native\beastmaster\beastmaster-controller.exe" --self-test
exit /b %errorlevel%
"@
    $taskCommands = $taskCommands -replace "`r?`n", "`r`n"
    [IO.File]::WriteAllText($taskBatch, $taskCommands, [Text.Encoding]::GetEncoding(936))
    & $env:ComSpec /d /c $taskBatch
    if ($LASTEXITCODE -ne 0) { throw 'Native build/self-test failed' }
    & node_modules/.bin/tsx scripts/build-beastmaster-runtime.ts --finalize
    if ($LASTEXITCODE -ne 0) { throw 'Native manifest finalization failed' }
} finally { Pop-Location }
