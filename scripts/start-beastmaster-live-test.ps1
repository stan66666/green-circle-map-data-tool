$ErrorActionPreference='Stop'
$taskProject=Split-Path -Parent $PSScriptRoot
$taskElectron=Join-Path $taskProject 'node_modules\electron\dist\electron.exe'
$taskNative=Join-Path $taskProject 'dist\native\beastmaster'
$taskPrivateEntry=Join-Path $taskProject 'dist\private'
& node (Join-Path $taskProject 'scripts\build-private-desktop.mjs')
if($LASTEXITCODE -ne 0) { throw 'Private desktop build failed.' }
if(!(Test-Path -LiteralPath $taskElectron) -or !(Test-Path -LiteralPath (Join-Path $taskProject 'dist\electron\main.js'))) { throw 'Build the desktop application before live testing.' }
$taskManifest=Get-Content -LiteralPath (Join-Path $taskNative 'build.json') -Raw | ConvertFrom-Json
foreach($taskArtifact in @(@('beastmaster-controller.exe',$taskManifest.controllerSha256),@('beastmaster-bridge.dll',$taskManifest.bridgeSha256),@('profiles.json',$taskManifest.profilesSha256),@('payload.bin',$taskManifest.payloads.'payload.bin'),@('payload-current.bin',$taskManifest.payloads.'payload-current.bin'),@('payload-platform.bin',$taskManifest.payloads.'payload-platform.bin'))) {
 if((Get-FileHash -LiteralPath (Join-Path $taskNative $taskArtifact[0]) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskArtifact[1]) { throw ('Artifact integrity failed: '+$taskArtifact[0]) }
}
# Warcraft launched by the platform runs elevated. Use standard Windows elevation, never disable protection.
Start-Process -FilePath $taskElectron -Verb RunAs -WindowStyle Hidden -WorkingDirectory $taskProject -ArgumentList @(('"'+$taskPrivateEntry+'"'))
