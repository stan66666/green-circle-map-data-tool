param([Parameter(Mandatory=$true)][string]$ConfigPath)
$ErrorActionPreference = 'Stop'
$configuration = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;using System.Text;using System.Runtime.InteropServices;
public static class GCGeometryOneShot {
 [StructLayout(LayoutKind.Sequential)]public struct Point {public int X,Y;}
 [StructLayout(LayoutKind.Sequential)]public struct Rect {public int Left,Top,Right,Bottom;}
 [DllImport("user32.dll")]public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")]public static extern uint GetDpiForWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetClassName(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")]public static extern bool GetClientRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")]public static extern bool ClientToScreen(IntPtr h,ref Point p);
 [DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);
 [DllImport("user32.dll")]public static extern IntPtr GetParent(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(Point p);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,UIntPtr w,IntPtr l,uint f,uint t,out UIntPtr r);
 [DllImport("user32.dll")]public static extern bool GetCursorPos(out Point p);
 [DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint b,UIntPtr e);
 [DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int z,uint f);
}
'@
[void][GCGeometryOneShot]::SetProcessDPIAware()
function Get-WindowMetadata([IntPtr]$WindowHandle) {
 if ($WindowHandle -eq [IntPtr]::Zero) {return [ordered]@{handle='0';valid=$false}}
 $ownerProcessId=[uint32]0
 [void][GCGeometryOneShot]::GetWindowThreadProcessId($WindowHandle,[ref]$ownerProcessId)
 $classBuffer=New-Object Text.StringBuilder 256
 [void][GCGeometryOneShot]::GetClassName($WindowHandle,$classBuffer,256)
 $outer=New-Object GCGeometryOneShot+Rect
 $client=New-Object GCGeometryOneShot+Rect
 $origin=New-Object GCGeometryOneShot+Point
 [void][GCGeometryOneShot]::GetWindowRect($WindowHandle,[ref]$outer)
 [void][GCGeometryOneShot]::GetClientRect($WindowHandle,[ref]$client)
 [void][GCGeometryOneShot]::ClientToScreen($WindowHandle,[ref]$origin)
 return [ordered]@{handle=$WindowHandle.ToInt64().ToString();valid=[GCGeometryOneShot]::IsWindow($WindowHandle);visible=[GCGeometryOneShot]::IsWindowVisible($WindowHandle);processId=$ownerProcessId;className=$classBuffer.ToString();rootHandle=[GCGeometryOneShot]::GetAncestor($WindowHandle,2).ToInt64().ToString();parentHandle=[GCGeometryOneShot]::GetParent($WindowHandle).ToInt64().ToString();outer=@{left=$outer.Left;top=$outer.Top;right=$outer.Right;bottom=$outer.Bottom};client=@{left=$client.Left;top=$client.Top;right=$client.Right;bottom=$client.Bottom};clientOriginScreen=@{x=$origin.X;y=$origin.Y};dpi=[GCGeometryOneShot]::GetDpiForWindow($WindowHandle)}
}
$target=[IntPtr]::new([long]$configuration.handle)
$targetRoot=[GCGeometryOneShot]::GetAncestor($target,2)
$targetMetadata=Get-WindowMetadata $target
if ($targetMetadata.processId -ne $configuration.processId) {throw 'QA HWND ownership differs from the launched process'}
$foregroundRequest=[GCGeometryOneShot]::SetForegroundWindow($targetRoot)
Start-Sleep -Milliseconds 150
$result=[ordered]@{at=[DateTimeOffset]::UtcNow.ToString('o');target=$targetMetadata;targetRoot=(Get-WindowMetadata $targetRoot);foregroundRequestSucceeded=$foregroundRequest;foreground=(Get-WindowMetadata ([GCGeometryOneShot]::GetForegroundWindow()));dom=$configuration;points=@();drag=@{attempted=$false;moved=$false;reason='Guard not yet evaluated'}}
foreach ($entry in $configuration.points) {
 $point=New-Object GCGeometryOneShot+Point
 $point.X=[int][Math]::Round($entry.cssX*($targetMetadata.client.right/$configuration.viewport.width))
 $point.Y=[int][Math]::Round($entry.cssY*($targetMetadata.client.bottom/$configuration.viewport.height))
 $clientPoint=@{x=$point.X;y=$point.Y}
 [void][GCGeometryOneShot]::ClientToScreen($target,[ref]$point)
 $under=[GCGeometryOneShot]::WindowFromPoint($point)
 $rootUnder=[GCGeometryOneShot]::GetAncestor($under,2)
 $reply=[UIntPtr]::Zero
 $packed=[IntPtr]::new([long](($point.Y -shl 16) -bor ($point.X -band 65535)))
 [void][GCGeometryOneShot]::SendMessageTimeout($target,132,[UIntPtr]::Zero,$packed,2,300,[ref]$reply)
 $result.points+=@{label=$entry.label;css=@{x=$entry.cssX;y=$entry.cssY};dprClient=@{x=[Math]::Round($entry.cssX*$configuration.viewport.dpr);y=[Math]::Round($entry.cssY*$configuration.viewport.dpr)};nativeClient=$clientPoint;screen=@{x=$point.X;y=$point.Y};hitTest=$reply.ToUInt64();underPoint=(Get-WindowMetadata $under);underAncestor=(Get-WindowMetadata $rootUnder)}
}
$center=$result.points | Where-Object {$_.label -eq 'visible-caption-center'}
$foregroundRoot=[GCGeometryOneShot]::GetAncestor([GCGeometryOneShot]::GetForegroundWindow(),2)
$owned=($center.underPoint.processId -eq $configuration.processId -and $center.underAncestor.handle -eq $result.targetRoot.handle -and $result.targetRoot.processId -eq $configuration.processId)
if ($owned -and $foregroundRoot -eq $targetRoot -and $center.hitTest -eq 2) {
 $cursor=New-Object GCGeometryOneShot+Point
 $before=New-Object GCGeometryOneShot+Rect
 $after=New-Object GCGeometryOneShot+Rect
 [void][GCGeometryOneShot]::GetCursorPos([ref]$cursor)
 [void][GCGeometryOneShot]::GetWindowRect($targetRoot,[ref]$before)
 $buttonDown=$false
 try {
  [void][GCGeometryOneShot]::SetCursorPos($center.screen.x,$center.screen.y)
  $recheck=New-Object GCGeometryOneShot+Point;$recheck.X=$center.screen.x;$recheck.Y=$center.screen.y
  $recheckUnder=[GCGeometryOneShot]::WindowFromPoint($recheck)
  $recheckMetadata=Get-WindowMetadata $recheckUnder
  if ($recheckMetadata.processId -ne $configuration.processId -or [GCGeometryOneShot]::GetAncestor($recheckUnder,2) -ne $targetRoot -or [GCGeometryOneShot]::GetAncestor([GCGeometryOneShot]::GetForegroundWindow(),2) -ne $targetRoot) {throw 'Ownership or foreground changed before mouse down'}
  $result.drag=@{attempted=$true;moved=$false;preMouseDownOwned=$true;before=@{left=$before.Left;top=$before.Top;right=$before.Right;bottom=$before.Bottom}}
  [GCGeometryOneShot]::mouse_event(2,0,0,0,[UIntPtr]::Zero);$buttonDown=$true
  Start-Sleep -Milliseconds 70
  [GCGeometryOneShot]::mouse_event(1,24,12,0,[UIntPtr]::Zero)
  Start-Sleep -Milliseconds 200
  [GCGeometryOneShot]::mouse_event(4,0,0,0,[UIntPtr]::Zero);$buttonDown=$false
  Start-Sleep -Milliseconds 70
  [void][GCGeometryOneShot]::GetWindowRect($targetRoot,[ref]$after)
  $result.drag.after=@{left=$after.Left;top=$after.Top;right=$after.Right;bottom=$after.Bottom}
  $result.drag.dx=$after.Left-$before.Left;$result.drag.dy=$after.Top-$before.Top
  $result.drag.moved=($result.drag.dx -ne 0 -or $result.drag.dy -ne 0)
 } catch {$result.drag.error=$_.Exception.Message}
 finally {
  if ($buttonDown) {[GCGeometryOneShot]::mouse_event(4,0,0,0,[UIntPtr]::Zero)}
  [void][GCGeometryOneShot]::SetCursorPos($cursor.X,$cursor.Y)
  [void][GCGeometryOneShot]::SetWindowPos($targetRoot,[IntPtr]::Zero,$before.Left,$before.Top,0,0,21)
 }
} else {
 $result.drag=@{attempted=$false;moved=$false;foregroundOwned=($foregroundRoot -eq $targetRoot);pointOwned=$owned;hitTest=$center.hitTest;reason='No input: visible caption center failed foreground, target-root ownership, or caption hit test'}
}
$result | ConvertTo-Json -Depth 12 -Compress
