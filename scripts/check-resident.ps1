# Windows-only smoke check for the packaged native resident (approved art required).
# Uses an isolated, temporary WebView2 profile. Input goes only to this instance.
param(
  [Parameter(Mandatory)][string]$Executable,
  [ValidateRange(1,50)][int]$Cycles=3
)
$ErrorActionPreference='Stop'
$exe=(Resolve-Path -LiteralPath $Executable).Path
if ((Split-Path -Leaf $exe) -ne 'wagespack.exe') { throw 'Expected a staged wagespack.exe' }
$profileRoot=Join-Path ([IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../artifacts'))) ('resident-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path $profileRoot -Force
$oldProfile=$env:WEBVIEW2_USER_DATA_FOLDER
$env:WEBVIEW2_USER_DATA_FOLDER=$profileRoot
if(-not ('ResidentProbe' -as [type])) {
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class ResidentProbe {
  public delegate bool EnumProc(IntPtr w, IntPtr p);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L,T,R,B; }
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int X,Y; }
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f,IntPtr p);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr w,out int pid);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr w,StringBuilder b,int max);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr w,StringBuilder b,int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out Rect r);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr w,uint message,IntPtr wp,IntPtr lp);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr w,IntPtr after,int x,int y,int cx,int cy,uint flags);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point pt);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr w,int n);
  [DllImport("user32.dll")] public static extern uint GetGuiResources(IntPtr p,uint flags);
  public static IntPtr Find(int pid,string name,bool visible) {
    var result=IntPtr.Zero;
    EnumWindows(delegate(IntPtr w,IntPtr l) {
      int id; GetWindowThreadProcessId(w,out id);
      if (id!=pid || (visible && !IsWindowVisible(w))) return true;
      var buf=new StringBuilder(64);
      GetWindowText(w,buf,64);
      if (buf.ToString()==name) {result=w; return false;}
      return true;
    }, IntPtr.Zero);
    return result;
  }
  public static string Class(IntPtr w) {
    var buf=new StringBuilder(64); GetClassName(w,buf,64); return buf.ToString();
  }
  public static bool Hit(int x,int y,IntPtr w) { return WindowFromPoint(new Point{X=x,Y=y})==w; }
}
'@
}
function Get-ProbeWindow([string]$Name,[bool]$Visible=$true){
  if ($app.HasExited) {throw "Test instance exited: $($app.ExitCode)"}
  [ResidentProbe]::Find($app.Id,"wagespack $Name",$Visible)
}
function Wait-ProbeCondition([string]$Description,[scriptblock]$Condition,[int]$Seconds=12){
  $until=[DateTime]::UtcNow.AddSeconds($Seconds)
  do {
    if (& $Condition) {return}
    Start-Sleep -Milliseconds 85
  } while([DateTime]::UtcNow -lt $until)
  throw "Timeout: $Description"
}
function Get-ProbeRect([IntPtr]$Window) {
  $r=[ResidentProbe+Rect]::new()
  if(![ResidentProbe]::GetWindowRect($Window,[ref]$r)){throw 'Window no longer available'}
  $r
}
function Invoke-ProbeClick([IntPtr]$Window) {
  $r=Get-ProbeRect $Window
  $loc=[IntPtr](([int](($r.B-$r.T)*.56) -shl 16) -bor [int](($r.R-$r.L)*.5))
  if(![ResidentProbe]::PostMessageW($Window,513,1,$loc)){throw 'Pointer down failed'}
  Start-Sleep -Milliseconds 65
  if(![ResidentProbe]::PostMessageW($Window,514,0,$loc)){throw 'Pointer up failed'}
}
function Get-ProbeBrowsers {
  @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($app.Id) AND Name='msedgewebview2.exe'" -Property ProcessId).Count
}
function Get-ProbeSnapshot([string]$Phase){
  $app.Refresh()
  [pscustomobject]@{ Phase=$Phase; PrivateMiB=[math]::Round($app.PrivateMemorySize64/1MB,2);
    WorkingSetMiB=[math]::Round($app.WorkingSet64/1MB,2); GDI=[ResidentProbe]::GetGuiResources($app.Handle,0);
    USER=[ResidentProbe]::GetGuiResources($app.Handle,1); Browsers=Get-ProbeBrowsers }
}
$oldDpi=[ResidentProbe]::SetThreadDpiAwarenessContext([IntPtr](-4))
$app=$null
try {
  $app=Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  Wait-ProbeCondition 'visible pet' { (Get-ProbeWindow Pet) -ne [IntPtr]::Zero }
  $pet=Get-ProbeWindow Pet
  if([ResidentProbe]::Class($pet) -ne 'WagespackResident'){throw 'Expected the native surface. Check the packaged sprites.'}
  if((Get-ProbeWindow Panel $false) -ne [IntPtr]::Zero -or (Get-ProbeBrowsers) -ne 0){throw 'Eager dashboard or browser'}
  if(([ResidentProbe]::GetWindowLong($pet,-20) -band 0x80008) -ne 0x80008){throw 'Missing layered or topmost style'}
  $r=Get-ProbeRect $pet
  if([ResidentProbe]::Hit($r.L+3,$r.T+3,$pet)){throw 'Transparent corner blocks input'}
  if(![ResidentProbe]::Hit([int](($r.L+$r.R)/2),[int](($r.T+$r.B)/2),$pet)){throw 'Pet center is not interactive'}
  Get-ProbeSnapshot 'launch'
  $positionFile=Join-Path $profileRoot position.txt
  if(Test-Path -LiteralPath $positionFile){throw 'Launch rewrote a position'}
  $x=$r.L-40; $y=$r.T-30
  if(![ResidentProbe]::SetWindowPos($pet,0,$x,$y,0,0,0x15)){throw 'Could not move test pet'}
  [void][ResidentProbe]::PostMessageW($pet,0x232,0,0)
  Wait-ProbeCondition 'persist final position' { (Test-Path -LiteralPath $positionFile) -and (Get-Content -LiteralPath $positionFile -Raw) -eq "$x,$y" }
  $stamp=(Get-Item -LiteralPath $positionFile).LastWriteTimeUtc
  for($i=1;$i -le $Cycles;$i++){
    Invoke-ProbeClick $pet
    Wait-ProbeCondition 'open panel' { (Get-ProbeWindow Panel) -ne [IntPtr]::Zero }
    $panel=Get-ProbeWindow Panel
    if((Get-ProbeBrowsers) -lt 1){throw 'Panel did not start a browser'}
    if($i -eq 1){
      Invoke-ProbeClick $pet
      Wait-ProbeCondition 'hide panel' { (Get-ProbeWindow Panel) -eq [IntPtr]::Zero }
      Invoke-ProbeClick $pet
      Wait-ProbeCondition 'quickly reopen same panel' { (Get-ProbeWindow Panel) -eq $panel }
    }
    if($i % 2) { [void][ResidentProbe]::PostMessageW($pet,0x100,0x1b,0) }
    else { [void][ResidentProbe]::PostMessageW($panel,0x10,0,0) }
    Wait-ProbeCondition 'release panel' { (Get-ProbeWindow Panel $false) -eq [IntPtr]::Zero }
    Wait-ProbeCondition 'release browser' { (Get-ProbeBrowsers) -eq 0 }
    if((Get-ProbeWindow Pet) -ne $pet){throw 'Pet disappeared'}
    Get-ProbeSnapshot "close-$i"
  }
  Stop-Process -InputObject $app
  $app.WaitForExit()
  $app=Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  Wait-ProbeCondition 'restart pet' { (Get-ProbeWindow Pet) -ne [IntPtr]::Zero }
  $end=Get-ProbeRect (Get-ProbeWindow Pet)
  if($end.L -ne $x -or $end.T -ne $y -or (Get-Item -LiteralPath $positionFile).LastWriteTimeUtc -ne $stamp){throw 'Position drift or redundant write'}
  if((Get-ProbeBrowsers) -ne 0){throw 'Browser started after restart'}
  Get-ProbeSnapshot 'restart'
} finally {
  if($app -and !$app.HasExited){Stop-Process -InputObject $app}
  [void][ResidentProbe]::SetThreadDpiAwarenessContext($oldDpi)
  $env:WEBVIEW2_USER_DATA_FOLDER=$oldProfile
}
