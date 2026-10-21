param([switch]$PrepareOnly)
$ErrorActionPreference='Stop'
if(!$PrepareOnly -and !([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
 Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',('"'+$PSCommandPath+'"'))
 exit 0
}
$taskRoot=Split-Path -Parent $PSScriptRoot
$taskProfiles=Get-Content -LiteralPath (Join-Path $taskRoot 'config\beastmaster-verified-profiles.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$taskRuntime=$taskProfiles.runtime | Where-Object name -eq 'CURRENT_LOCAL_TEST'
$taskMap=$taskProfiles.maps | Where-Object name -eq 'CURRENT_LOCAL_TEST'
$taskGame=Join-Path $taskRoot 'tmp\beastmaster-clean-124\Warcraft'
$taskNative=Join-Path $taskRoot 'dist\native\beastmaster'
$taskLog=Join-Path $taskRoot 'app_data\logs\beastmaster-clean-local-test.jsonl'
$taskConfigPath=Join-Path $taskRoot 'app_data\config\beastmaster-clean-local-test.json'
if(Get-Process -Name War3 -ErrorAction SilentlyContinue) { throw 'Exit Warcraft before CLEAN_LOCAL_TEST.' }
New-Item -ItemType Directory -Path $taskGame,(Split-Path -Parent $taskLog),(Split-Path -Parent $taskConfigPath) -Force | Out-Null
$taskCore=@(@('War3.exe',(Join-Path $taskRuntime.gameDirectory 'War3.exe'),$taskRuntime.warcraftExeSha256),@('Game.dll',$taskRuntime.gameDllPath,$taskRuntime.gameDllSha256),@('Storm.dll',(Join-Path $taskRuntime.gameDirectory 'Storm.dll'),$taskRuntime.stormDllSha256))
foreach($taskFile in $taskCore) {
 if((Get-FileHash -LiteralPath $taskFile[1]).Hash.ToLowerInvariant() -ne $taskFile[2]) {throw ('Source identity mismatch: '+$taskFile[0])}
 $taskDestination=Join-Path $taskGame $taskFile[0]
 if(!(Test-Path -LiteralPath $taskDestination) -or (Get-FileHash -LiteralPath $taskDestination).Hash.ToLowerInvariant() -ne $taskFile[2]) {Copy-Item -LiteralPath $taskFile[1] -Destination $taskDestination}
 if((Get-FileHash -LiteralPath $taskDestination).Hash.ToLowerInvariant() -ne $taskFile[2]) {throw 'Local copy identity mismatch'}
}
# Only explicit game resources and imported runtime dependencies; no launcher/plugins.
foreach($taskName in @('WAR3.MPQ','War3Patch.mpq','War3x.mpq','War3xlocal.mpq','ijl15.dll','Mss32.dll','msvcr80.dll','msvcp80.dll')) {
 $taskSource=Join-Path $taskRuntime.gameDirectory $taskName
 $taskDestination=Join-Path $taskGame $taskName
 if(!(Test-Path -LiteralPath $taskDestination) -or (Get-Item -LiteralPath $taskDestination).Length -ne (Get-Item -LiteralPath $taskSource).Length) {Copy-Item -LiteralPath $taskSource -Destination $taskDestination}
}
$taskMapFolder=Join-Path $taskGame 'Maps\Download'
New-Item -ItemType Directory -Path $taskMapFolder -Force | Out-Null
$taskLocalMap=Join-Path $taskMapFolder 'qcloud_20197320.w3x'
if((Get-FileHash -LiteralPath $taskMap.mapPath).Hash.ToLowerInvariant() -ne $taskMap.mapSha256) {throw 'Original map identity mismatch'}
Copy-Item -LiteralPath $taskMap.mapPath -Destination $taskLocalMap -Force
if((Get-FileHash -LiteralPath $taskLocalMap).Hash.ToLowerInvariant() -ne $taskMap.mapSha256) {throw 'Local map identity mismatch'}
$taskManifest=Get-Content -LiteralPath (Join-Path $taskNative 'build.json') -Raw | ConvertFrom-Json
foreach($taskArtifact in @(@('beastmaster-controller.exe',$taskManifest.controllerSha256),@('beastmaster-bridge.dll',$taskManifest.bridgeSha256),@('profiles.json',$taskManifest.profilesSha256),@('payload.bin',$taskManifest.payloads.'payload.bin'),@('payload-current.bin',$taskManifest.payloads.'payload-current.bin'))) {
 if((Get-FileHash -LiteralPath (Join-Path $taskNative $taskArtifact[0])).Hash.ToLowerInvariant() -ne $taskArtifact[1]) {throw ('Artifact mismatch: '+$taskArtifact[0])}
}
$taskWhy=@{
 jassLoader='Compiles the map script and calls the actual file reader';fileReader='Calls Storm file read; first caller context';mapLoaderA='Map-only caller context A';mapLoaderB='Map-only caller context B';registerNative='Registers BMSLGuardV1';nativeTlsBridge='Registry TLS path used by registration';nativeRecordWriter='Creates the native record';getTls='TLS5 scope and registration identity';findNative='Verifies the registered guard';GetSpellAbilityId='Capture A0MN scope';GetTriggerUnit='Beastmaster caster scope';GetUnitTypeId='Caster tower identity';GetSpellTargetUnit='Captured target';GetUnitAbilityLevel='Proves A0SO applied';MapCompilationCaller='Owns the verified precompile call';CompilationEntry='Original synchronous compiler';CompilationInput='Constructs compiler input';ParserDispatch='Dispatches JASS parser';LexerSourceConstructor='Consumes filename/source pairs';RegistrationGetSpellAbilityId='Proves binding of the capture native';RegistrationGetTriggerUnit='Proves binding of the caster native';RegistrationGetUnitTypeId='Proves binding of the type native';RegistrationGetSpellTargetUnit='Proves binding of the target native';RegistrationGetUnitAbilityLevel='Proves binding of the application-check native'
}
$taskSymbols=@($taskRuntime.signatures | ForEach-Object { [ordered]@{symbol=$_.name;whyRequired=$taskWhy[$_.name];module=@('Game.dll','Storm.dll')[$_.module];rva=$_.rva;signatureReference=('config/beastmaster-verified-profiles.json:CURRENT_LOCAL_TEST/'+$_.name);result='PENDING'} })
$taskIdentity=[ordered]@{mode='CLEAN_LOCAL_TEST';programVersion='1.0.25';warcraftVersion=$taskRuntime.warcraftVersion;warcraftExeSha256=$taskRuntime.warcraftExeSha256;gameDllSha256=$taskRuntime.gameDllSha256;stormDllSha256=$taskRuntime.stormDllSha256;mapSha256=$taskMap.mapSha256;enabled=$true;selectedSkillId=$taskMap.alchemySkillId;payloadSha256=$taskMap.replacementFunctionHash;controllerSha256=$taskManifest.controllerSha256;bridgeSha256=$taskManifest.bridgeSha256}
$taskHasher=[Security.Cryptography.SHA256]::Create()
$taskHash=[BitConverter]::ToString($taskHasher.ComputeHash([Text.Encoding]::UTF8.GetBytes(($taskIdentity | ConvertTo-Json -Compress)))).Replace('-','').ToLowerInvariant()
$taskHasher.Dispose()
$taskConfig=[ordered]@{identity=$taskIdentity;configHash=$taskHash;gameDirectory=$taskGame;mapPath=$taskLocalMap;REQUIRED_RUNTIME_SYMBOLS=$taskSymbols;result='PREPARED'}
$taskConfig | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $taskConfigPath -Encoding UTF8
if($PrepareOnly) {Write-Output ('CLEAN_LOCAL_TEST prepared: '+$taskGame);exit 0}
$taskStart=New-Object Diagnostics.ProcessStartInfo
$taskStart.FileName=Join-Path $taskNative 'beastmaster-controller.exe'
$taskStart.Arguments='"'+$taskGame+'" "'+$taskLocalMap+'" 1 '+$PID+' '+$taskHash+' "'+(Join-Path $taskGame 'Game.dll')+'" CLEAN_LOCAL_TEST'
$taskStart.UseShellExecute=$false;$taskStart.CreateNoWindow=$true;$taskStart.RedirectStandardInput=$true;$taskStart.RedirectStandardOutput=$true
$taskController=[Diagnostics.Process]::Start($taskStart)
try {
 while(($taskLine=$taskController.StandardOutput.ReadLine()) -ne $null) {
  $taskEvent=$taskLine | ConvertFrom-Json
  $taskEntry=[ordered]@{timestamp=[DateTime]::UtcNow.ToString('o');mode='CLEAN_LOCAL_TEST';configHash=$taskHash;event=$taskEvent}
  $taskEntry | ConvertTo-Json -Compress -Depth 8 | Add-Content -LiteralPath $taskLog -Encoding UTF8
  Write-Output $taskLine
  if($taskEvent.state -eq 'REQUIRED_RUNTIME_SYMBOL') {foreach($taskSymbol in $taskSymbols) {if($taskSymbol.symbol -eq $taskEvent.symbol) {$taskSymbol.result=$taskEvent.result;$taskSymbol.runtimeSignatureSha256=$taskEvent.runtimeSignatureSha256}}}
  if($taskEvent.state -eq 'LIVE_INTERFACE_FAIL' -and $taskEvent.function) {foreach($taskSymbol in $taskSymbols) {if($taskSymbol.symbol -eq $taskEvent.function) {$taskSymbol.result='FAIL'}}}
  $taskConfig.result=$taskEvent.state
  if($taskEvent.state -eq 'CLEAN_LOCAL_TEST_PASS') {$taskConfig.liveResult=$taskEvent}
  $taskConfig | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $taskConfigPath -Encoding UTF8
 }
 $taskController.WaitForExit()
} finally {
 if(!$taskController.HasExited) {$taskController.StandardInput.WriteLine('STOP');$taskController.WaitForExit(5000) | Out-Null}
 $taskController.Dispose()
}
