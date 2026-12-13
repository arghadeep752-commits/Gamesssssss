<#
  Cloud PC agent (Windows PowerShell 5.1). Runs hidden while Windows is signed
  in and talks to the Cloud PC portal through the shared folder
  (\\host.lan\Data\.cloudpc):

    agent.json      heartbeat: screen size, available sizes, installs, Unity
    clipboard.json  text copied in Windows, for the phone
    inbox\*.json    commands from the app: screen size, clipboard, open app,
                    install app, time zone, restart
    outbox\*.json   command results
#>
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$AgentVersion = '1.0.4'
$Root = 'C:\CloudPC'
$StateDir = '\\host.lan\Data\.cloudpc'
$Inbox = Join-Path $StateDir 'inbox'
$Outbox = Join-Path $StateDir 'outbox'
$AppsFile = Join-Path $Root 'apps-state.json'
$LogFile = Join-Path $Root 'agent.log'
$LogDir = Join-Path $Root 'logs'
$DoneFlag = Join-Path $Root 'setup.done'
$HubExe = 'C:\Program Files\Unity Hub\Unity Hub.exe'
# Commands come straight from the portal over HTTP (the shared folder is the
# fallback: Windows can see its folder listing late).
$PortalUrl = 'http://host.lan:8080'
$TokenFile = Join-Path $StateDir 'agent-token'
$EditorRoot = 'C:\Program Files\Unity\Hub\Editor'
$Utf8 = New-Object System.Text.UTF8Encoding($false)

$mutex = New-Object System.Threading.Mutex($false, 'Global\CloudPCAgent')
if (-not $mutex.WaitOne(0)) { exit 0 }
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class CpcNative {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct DEVMODE {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion;
        public short dmDriverVersion;
        public short dmSize;
        public short dmDriverExtra;
        public int dmFields;
        public int dmPositionX;
        public int dmPositionY;
        public int dmDisplayOrientation;
        public int dmDisplayFixedOutput;
        public short dmColor;
        public short dmDuplex;
        public short dmYResolution;
        public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel;
        public int dmPelsWidth;
        public int dmPelsHeight;
        public int dmDisplayFlags;
        public int dmDisplayFrequency;
        public int dmICMMethod;
        public int dmICMIntent;
        public int dmMediaType;
        public int dmDitherType;
        public int dmReserved1;
        public int dmReserved2;
        public int dmPanningWidth;
        public int dmPanningHeight;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }

    [DllImport("user32.dll", CharSet = CharSet.Ansi, EntryPoint = "EnumDisplaySettingsA")]
    static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

    [DllImport("user32.dll", CharSet = CharSet.Ansi, EntryPoint = "ChangeDisplaySettingsA")]
    static extern int ChangeDisplaySettings(ref DEVMODE devMode, int flags);

    [DllImport("user32.dll")]
    static extern bool GetLastInputInfo(ref LASTINPUTINFO info);

    static DEVMODE NewMode() {
        DEVMODE d = new DEVMODE();
        d.dmDeviceName = new string(new char[32]);
        d.dmFormName = new string(new char[32]);
        d.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        return d;
    }

    public static int[] Current() {
        DEVMODE d = NewMode();
        if (EnumDisplaySettings(null, -1, ref d)) return new int[] { d.dmPelsWidth, d.dmPelsHeight };
        return new int[] { 0, 0 };
    }

    public static string[] Modes() {
        List<string> list = new List<string>();
        DEVMODE d = NewMode();
        for (int i = 0; EnumDisplaySettings(null, i, ref d); i++) {
            if (d.dmBitsPerPel < 24 || d.dmPelsWidth < 800 || d.dmPelsHeight < 600) continue;
            string s = d.dmPelsWidth + "x" + d.dmPelsHeight;
            if (!list.Contains(s)) list.Add(s);
            if (i > 2000) break;
        }
        return list.ToArray();
    }

    public static int SetMode(int w, int h) {
        DEVMODE d = NewMode();
        if (!EnumDisplaySettings(null, -1, ref d)) return -100;
        d.dmPelsWidth = w;
        d.dmPelsHeight = h;
        d.dmFields = 0x00080000 | 0x00100000;
        int r = ChangeDisplaySettings(ref d, 2);
        if (r != 0) return r;
        return ChangeDisplaySettings(ref d, 1);
    }

    public static uint IdleMs() {
        LASTINPUTINFO l = new LASTINPUTINFO();
        l.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
        if (!GetLastInputInfo(ref l)) return 0;
        return unchecked((uint)Environment.TickCount - l.dwTime);
    }
}
'@

function Write-Log([string]$Message) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  try {
    if ((Test-Path -LiteralPath $LogFile) -and (Get-Item -LiteralPath $LogFile).Length -gt 1MB) {
      Move-Item -LiteralPath $LogFile -Destination ($LogFile + '.old') -Force
    }
    Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8
  } catch { }
  try { Add-Content -LiteralPath (Join-Path $StateDir 'agent.log') -Value $line -Encoding UTF8 } catch { }
}

function Write-JsonFile([string]$Path, $Object) {
  $json = $Object | ConvertTo-Json -Depth 6 -Compress
  $dir = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $tmp = $Path + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
  [IO.File]::WriteAllText($tmp, $json, $Utf8)
  Move-Item -LiteralPath $tmp -Destination $Path -Force
}

function Read-JsonFile([string]$Path) {
  try { return (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json) } catch { return $null }
}

# ---- installed apps ----------------------------------------------------------------
$Apps = @{}
$saved = Read-JsonFile $AppsFile
if ($saved) { foreach ($p in $saved.PSObject.Properties) { $Apps[$p.Name] = [string]$p.Value } }
foreach ($k in @($Apps.Keys)) { if ($Apps[$k] -eq 'installing' -or $Apps[$k] -eq 'queued') { $Apps[$k] = 'failed' } }

function Save-Apps { try { Write-JsonFile $AppsFile $Apps } catch { } }

# Unity Hub 3 lives in Program Files; the newer native Hub is an app package
# (UnityTechnologies.UnityHub) that Hub 3 can update itself into.
function Get-HubPackage {
  try { return Get-AppxPackage -Name 'UnityTechnologies.UnityHub' -ErrorAction Stop | Select-Object -First 1 } catch { return $null }
}

function Test-Hub {
  if (Test-Path -LiteralPath $HubExe) { return $true }
  return [bool](Get-HubPackage)
}

function Start-Hub {
  if (Test-Path -LiteralPath $HubExe) { Start-Process -FilePath $HubExe; return $true }
  $pkg = Get-HubPackage
  if (-not $pkg) { return $false }
  try { Start-Process -FilePath 'unityhub'; return $true } catch { }
  try {
    $appId = (Get-AppxPackageManifest -Package $pkg.PackageFullName).Package.Applications.Application.Id | Select-Object -First 1
    Start-Process -FilePath 'explorer.exe' -ArgumentList ('shell:AppsFolder\' + $pkg.PackageFamilyName + '!' + $appId)
    return $true
  } catch { return $false }
}

function Update-Builtins {
  $checks = @{
    unityhub = $HubExe
    vscode   = 'C:\Program Files\Microsoft VS Code\Code.exe'
    edge     = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
    git      = 'C:\Program Files\Git\cmd\git.exe'
    '7zip'   = 'C:\Program Files\7-Zip\7zFM.exe'
  }
  foreach ($k in $checks.Keys) {
    if (Test-Path -LiteralPath $checks[$k]) { $Apps[$k] = 'installed' }
    elseif ($Apps[$k] -eq 'installed') { $Apps.Remove($k) }
  }
  if (-not $Apps['unityhub'] -and (Get-HubPackage)) { $Apps['unityhub'] = 'installed' }
}

function Get-UnityVersion {
  if (-not (Test-Path -LiteralPath $EditorRoot)) { return $null }
  $dirs = Get-ChildItem -LiteralPath $EditorRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'Editor\Unity.exe') } |
    Sort-Object Name -Descending
  if ($dirs) { return $dirs[0].Name }
  return $null
}

# ---- background installs (one at a time) -------------------------------------------------
$Queue = New-Object System.Collections.Queue
$Current = $null

function Add-Install($a) {
  $id = [string]$a.app
  if ($Apps[$id] -eq 'installing' -or $Apps[$id] -eq 'queued') { return 'Already on the way' }
  $Apps[$id] = 'queued'
  $Queue.Enqueue($a)
  Save-Apps
  return 'Queued'
}

function Step-Installs {
  if ($script:Current) {
    $c = $script:Current
    if ($c.proc.HasExited) {
      $code = $c.proc.ExitCode
      $ok = @(0, 1641, 3010) -contains $code
      $script:Apps[$c.id] = $(if ($ok) { 'installed' } else { 'failed' })
      Write-Log ('Install of {0} finished with code {1}' -f $c.name, $code)
      $script:Current = $null
      Save-Apps
    } elseif (((Get-Date) - $c.started).TotalMinutes -gt 150) {
      try { $c.proc.Kill() } catch { }
      $script:Apps[$c.id] = 'failed'
      $script:Current = $null
      Save-Apps
    }
    return
  }
  if ($script:Queue.Count -eq 0) { return }
  $a = $script:Queue.Dequeue()
  $id = [string]$a.app
  $log = Join-Path $LogDir ('install-' + $id + '.log')
  $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Root 'install-app.ps1'),
               '-Kind', [string]$a.kind, '-Log', $log)
  if ($a.choco) { $argList += @('-Packages', ((@($a.choco)) -join ',')) }
  if ($a.modules) { $argList += @('-Modules', ((@($a.modules)) -join ',')) }
  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList $argList -PassThru -WindowStyle Hidden
  $script:Current = @{ id = $id; name = [string]$a.name; proc = $p; started = Get-Date }
  $script:Apps[$id] = 'installing'
  Save-Apps
  Write-Log ('Installing ' + $a.name)
}

# ---- commands -------------------------------------------------------------------------------
$TimeZones = @{
  'Asia/Kolkata' = 'India Standard Time'; 'Asia/Calcutta' = 'India Standard Time'
  'Asia/Dhaka' = 'Bangladesh Standard Time'; 'Asia/Karachi' = 'Pakistan Standard Time'
  'Asia/Kathmandu' = 'Nepal Standard Time'; 'Asia/Colombo' = 'Sri Lanka Standard Time'
  'Asia/Dubai' = 'Arabian Standard Time'; 'Asia/Riyadh' = 'Arab Standard Time'
  'Asia/Bangkok' = 'SE Asia Standard Time'; 'Asia/Jakarta' = 'SE Asia Standard Time'; 'Asia/Ho_Chi_Minh' = 'SE Asia Standard Time'
  'Asia/Singapore' = 'Singapore Standard Time'; 'Asia/Kuala_Lumpur' = 'Singapore Standard Time'; 'Asia/Manila' = 'Singapore Standard Time'
  'Asia/Shanghai' = 'China Standard Time'; 'Asia/Hong_Kong' = 'China Standard Time'; 'Asia/Taipei' = 'Taipei Standard Time'
  'Asia/Tokyo' = 'Tokyo Standard Time'; 'Asia/Seoul' = 'Korea Standard Time'
  'Australia/Sydney' = 'AUS Eastern Standard Time'; 'Australia/Melbourne' = 'AUS Eastern Standard Time'; 'Australia/Perth' = 'W. Australia Standard Time'
  'Pacific/Auckland' = 'New Zealand Standard Time'
  'Europe/London' = 'GMT Standard Time'; 'Europe/Dublin' = 'GMT Standard Time'; 'Europe/Lisbon' = 'GMT Standard Time'
  'Europe/Berlin' = 'W. Europe Standard Time'; 'Europe/Amsterdam' = 'W. Europe Standard Time'; 'Europe/Rome' = 'W. Europe Standard Time'
  'Europe/Paris' = 'Romance Standard Time'; 'Europe/Madrid' = 'Romance Standard Time'; 'Europe/Brussels' = 'Romance Standard Time'
  'Europe/Warsaw' = 'Central European Standard Time'; 'Europe/Athens' = 'GTB Standard Time'; 'Europe/Istanbul' = 'Turkey Standard Time'
  'Europe/Moscow' = 'Russian Standard Time'; 'Africa/Cairo' = 'Egypt Standard Time'; 'Africa/Lagos' = 'W. Central Africa Standard Time'
  'Africa/Johannesburg' = 'South Africa Standard Time'; 'Africa/Nairobi' = 'E. Africa Standard Time'
  'America/New_York' = 'Eastern Standard Time'; 'America/Toronto' = 'Eastern Standard Time'
  'America/Chicago' = 'Central Standard Time'; 'America/Denver' = 'Mountain Standard Time'; 'America/Phoenix' = 'US Mountain Standard Time'
  'America/Los_Angeles' = 'Pacific Standard Time'; 'America/Vancouver' = 'Pacific Standard Time'; 'America/Anchorage' = 'Alaskan Standard Time'
  'Pacific/Honolulu' = 'Hawaiian Standard Time'; 'America/Mexico_City' = 'Central Standard Time (Mexico)'
  'America/Sao_Paulo' = 'E. South America Standard Time'; 'America/Argentina/Buenos_Aires' = 'Argentina Standard Time'
  'America/Bogota' = 'SA Pacific Standard Time'; 'America/Lima' = 'SA Pacific Standard Time'
  'UTC' = 'UTC'; 'Etc/UTC' = 'UTC'
}

function Set-PhoneTimeZone([string]$Iana, [int]$OffsetMinutes) {
  $id = $TimeZones[$Iana]
  if (-not $id) {
    $match = [TimeZoneInfo]::GetSystemTimeZones() | Where-Object { [int]$_.BaseUtcOffset.TotalMinutes -eq $OffsetMinutes } | Select-Object -First 1
    if ($match) { $id = $match.Id }
  }
  if (-not $id) { return @{ ok = $false; message = 'Unknown time zone ' + $Iana } }
  & tzutil.exe /s $id
  return @{ ok = ($LASTEXITCODE -eq 0); message = 'Time zone: ' + $id }
}

function Set-ScreenSize([int]$W, [int]$H) {
  $r = [CpcNative]::SetMode($W, $H)
  if ($r -eq 0) { return @{ ok = $true; message = ('Screen is now {0}x{1}' -f $W, $H) } }
  # Not available: use the closest size with the same shape.
  $want = [double]$W / $H
  $best = $null
  $bestScore = [double]::MaxValue
  foreach ($m in [CpcNative]::Modes()) {
    $p = $m.Split('x')
    $mw = [int]$p[0]
    $mh = [int]$p[1]
    $score = [Math]::Abs(([double]$mw / $mh) - $want) * 4000 + [Math]::Abs($mw * $mh - $W * $H) / 1000
    if ($score -lt $bestScore) { $bestScore = $score; $best = @($mw, $mh) }
  }
  if ($best) {
    $r2 = [CpcNative]::SetMode($best[0], $best[1])
    if ($r2 -eq 0) { return @{ ok = $true; message = ('{0}x{1} is not available, using {2}x{3}' -f $W, $H, $best[0], $best[1]) } }
  }
  return @{ ok = $false; message = ('Could not change the screen size (code {0})' -f $r) }
}

function Find-StartMenuApp([string]$Pattern) {
  $dirs = @((Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'),
            (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
            [Environment]::GetFolderPath('CommonDesktopDirectory'),
            [Environment]::GetFolderPath('Desktop'))
  foreach ($d in $dirs) {
    if (-not (Test-Path -LiteralPath $d)) { continue }
    $hit = Get-ChildItem -LiteralPath $d -Recurse -Filter ($Pattern + '.lnk') -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -notmatch 'Uninstall|Readme|Help|Documentation|Website' } | Select-Object -First 1
    if ($hit) { return $hit.FullName }
  }
  return $null
}

function Open-App($a) {
  $map = @{
    unityhub     = $HubExe
    vscode       = 'C:\Program Files\Microsoft VS Code\Code.exe'
    edge         = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
    explorer     = 'explorer.exe'
    taskmgr      = 'taskmgr.exe'
    controlpanel = 'control.exe'
    cmd          = 'cmd.exe'
    powershell   = 'powershell.exe'
    notepad      = 'notepad.exe'
    gitbash      = 'C:\Program Files\Git\git-bash.exe'
    '7zip'       = 'C:\Program Files\7-Zip\7zFM.exe'
  }
  $id = [string]$a.app
  try {
    if ($id -eq 'shared') { Start-Process -FilePath 'explorer.exe' -ArgumentList '\\host.lan\Data'; return @{ ok = $true; message = 'Opened Shared' } }
    if ($id -eq 'settings') { Start-Process 'ms-settings:'; return @{ ok = $true; message = 'Opened Settings' } }
    if ($id -eq 'unityhub') {
      if (Start-Hub) { return @{ ok = $true; message = 'Opened' } }
      return @{ ok = $false; message = 'Not installed yet' }
    }
    if ($id -eq 'display') { Start-Process 'ms-settings:display'; return @{ ok = $true; message = 'Opened Display settings' } }
    if ($map.ContainsKey($id)) {
      $target = $map[$id]
      if (($target -like '*\*') -and -not (Test-Path -LiteralPath $target)) { return @{ ok = $false; message = 'Not installed yet' } }
      Start-Process -FilePath $target
      return @{ ok = $true; message = 'Opened' }
    }
    if ($a.lnk) {
      $lnk = Find-StartMenuApp ([string]$a.lnk)
      if ($lnk) { Start-Process -FilePath $lnk; return @{ ok = $true; message = 'Opened ' + $a.name } }
    }
    return @{ ok = $false; message = 'Could not find ' + $id }
  } catch {
    return @{ ok = $false; message = $_.Exception.Message }
  }
}

$script:IgnoreClip = $null

function Invoke-Command1($c) {
  $a = $c.args
  switch ([string]$c.cmd) {
    'resolution' { return (Set-ScreenSize ([int]$a.w) ([int]$a.h)) }
    'clipboard' {
      $text = [string]$a.text
      $script:IgnoreClip = $text
      Set-Clipboard -Value $text
      return @{ ok = $true; message = 'Clipboard set' }
    }
    'open' { return (Open-App $a) }
    'install' { return @{ ok = $true; message = (Add-Install $a) } }
    'timezone' { return (Set-PhoneTimeZone ([string]$a.iana) ([int]$a.offset)) }
    'restart' { Start-Process -FilePath 'shutdown.exe' -ArgumentList @('/r', '/t', '3', '/f'); return @{ ok = $true; message = 'Restarting' } }
    'shutdown' { Start-Process -FilePath 'shutdown.exe' -ArgumentList @('/s', '/t', '3', '/f'); return @{ ok = $true; message = 'Shutting down' } }
    'retrim' { Optimize-Volume -DriveLetter C -ReTrim | Out-Null; return @{ ok = $true; message = 'Done' } }
    'lock-off' { return @{ ok = $true; message = 'Done' } }
    default { return @{ ok = $false; message = 'Unknown command' } }
  }
}

$script:Token = ''
$script:HttpOk = $false
$script:HttpRetryAt = [DateTime]::MinValue
$script:Seen = New-Object 'System.Collections.Generic.HashSet[string]'

function Read-Token {
  try { $script:Token = ([IO.File]::ReadAllText($TokenFile)).Trim() } catch { $script:Token = '' }
}

function Invoke-Portal([string]$Method, [string]$Path, $Body = $null) {
  $req = [System.Net.HttpWebRequest]::Create($PortalUrl + $Path)
  $req.Method = $Method
  $req.Timeout = 4000
  $req.ReadWriteTimeout = 4000
  $req.Proxy = $null
  $req.KeepAlive = $true
  $req.Headers.Add('X-CloudPC', '1')
  $req.Headers.Add('X-CloudPC-Agent', $script:Token)
  if ($null -ne $Body) {
    $bytes = $Utf8.GetBytes(($Body | ConvertTo-Json -Depth 6 -Compress))
    $req.ContentType = 'application/json'
    $req.ContentLength = $bytes.Length
    $stream = $req.GetRequestStream()
    try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Close() }
  }
  $resp = $req.GetResponse()
  try {
    $reader = New-Object System.IO.StreamReader($resp.GetResponseStream(), $Utf8)
    $text = $reader.ReadToEnd()
    $reader.Close()
  } finally { $resp.Close() }
  if (-not $text) { return $null }
  return ($text | ConvertFrom-Json)
}

function Send-Result($c, $res) {
  $res.id = [string]$c.id
  $res.time = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  if ($script:HttpOk) {
    try { $null = Invoke-Portal 'POST' '/api/agent/result' $res; return } catch { }
  }
  try { Write-JsonFile (Join-Path $Outbox ([string]$c.id + '.json')) $res } catch { }
}

function Invoke-AgentCommand($c) {
  $id = [string]$c.id
  if (-not $id -or -not $script:Seen.Add($id)) { return }
  $res = $null
  try { $res = Invoke-Command1 $c } catch { $res = @{ ok = $false; message = $_.Exception.Message } }
  if (-not $res) { $res = @{ ok = $false; message = 'No result' } }
  Send-Result $c $res
  Write-Log ('{0}: {1}' -f $c.cmd, $res.message)
}

function Step-Inbox {
  if (-not (Test-Path -LiteralPath $Inbox)) { return }
  $files = Get-ChildItem -LiteralPath $Inbox -Filter '*.json' -ErrorAction SilentlyContinue | Sort-Object Name
  foreach ($f in $files) {
    $c = Read-JsonFile $f.FullName
    Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
    if (-not $c) { continue }
    Invoke-AgentCommand $c
  }
}

function Step-Commands {
  if ((Get-Date) -ge $script:HttpRetryAt) {
    if (-not $script:Token) { Read-Token }
    try {
      for ($n = 0; $n -lt 10; $n++) {
        $r = Invoke-Portal 'GET' '/api/agent/next'
        if (-not $r -or -not $r.command) { break }
        $script:HttpOk = $true
        Invoke-AgentCommand $r.command
      }
      if (-not $script:HttpOk) { Write-Log ('Connected to the portal at ' + $PortalUrl) }
      $script:HttpOk = $true
      return
    } catch {
      if ($script:HttpOk -or $script:HttpRetryAt -eq [DateTime]::MinValue) {
        Write-Log ('Portal link unavailable (' + $_.Exception.Message + '); using the shared folder')
      }
      $script:HttpOk = $false
      $script:HttpRetryAt = (Get-Date).AddSeconds(15)
      Read-Token
    }
  }
  Step-Inbox
}

# ---- clipboard to phone ----------------------------------------------------------------------
$script:LastClip = $null
$script:ClipSeq = 0
$prev = Read-JsonFile (Join-Path $StateDir 'clipboard.json')
if ($prev -and $prev.seq) { $script:ClipSeq = [int64]$prev.seq }

function Step-Clipboard {
  $text = $null
  try { $text = Get-Clipboard -Format Text -Raw } catch { return }
  if ($null -eq $text -or $text -eq $script:LastClip) { return }
  $script:LastClip = $text
  if ($text -eq $script:IgnoreClip) { return }
  if ($text.Length -gt 200000) { $text = $text.Substring(0, 200000) }
  $script:ClipSeq = [Math]::Max($script:ClipSeq + 1, [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
  try { Write-JsonFile (Join-Path $StateDir 'clipboard.json') ([ordered]@{ seq = $script:ClipSeq; text = $text }) } catch { }
}

# ---- heartbeat ------------------------------------------------------------------------------------
$script:ModesCache = $null
$script:ModesAt = [DateTime]::MinValue
$script:HubFound = $false

$script:AppsAt = [DateTime]::MinValue

function Write-Heartbeat {
  if (((Get-Date) - $script:ModesAt).TotalMinutes -gt 2 -or -not $script:ModesCache) {
    try { $script:ModesCache = [CpcNative]::Modes() } catch { $script:ModesCache = @() }
    $script:ModesAt = Get-Date
  }
  if (((Get-Date) - $script:AppsAt).TotalSeconds -ge 20) {
    Update-Builtins
    $script:HubFound = Test-Hub
    $script:AppsAt = Get-Date
  }
  $cur = [CpcNative]::Current()
  $busy = $null
  if ($script:Current) { $busy = 'Installing ' + $script:Current.name + '...' }
  elseif ($script:Queue.Count -gt 0) { $busy = 'Getting ready to install...' }
  $unityRunning = $false
  try { $unityRunning = [bool](Get-Process -Name 'Unity' -ErrorAction SilentlyContinue) } catch { }
  $hb = [ordered]@{
    time    = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    version = $AgentVersion
    screen  = [ordered]@{ w = $cur[0]; h = $cur[1] }
    modes   = @($script:ModesCache)
    idleMs  = [CpcNative]::IdleMs()
    busy    = $busy
    apps    = $script:Apps
    unity   = [ordered]@{ hub = $script:HubFound; editor = (Get-UnityVersion); running = $unityRunning }
    setup   = $(if (Test-Path -LiteralPath $DoneFlag) { 'done' } else { 'running' })
    license = $script:License
  }
  Write-JsonFile (Join-Path $StateDir 'agent.json') $hb
}

# ---- Windows evaluation licence -------------------------------------------------------------------
# Until the evaluation is activated online, Windows turns itself off about an
# hour after it starts. Check now and then; if it is not activated, start an
# online activation in the background (it can take a minute or two).
$script:License = $null
function Step-License {
  $lic = $null
  try {
    $lic = Get-CimInstance -ClassName SoftwareLicensingProduct -ErrorAction Stop `
      -Filter "ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL" | Select-Object -First 1
  } catch { return }
  if (-not $lic) { return }
  $script:License = [ordered]@{ status = [int]$lic.LicenseStatus; name = [string]$lic.Name; minutesLeft = [int]$lic.GracePeriodRemaining }
  if ($lic.LicenseStatus -ne 1) {
    Write-Log ('Windows is not activated (status {0}); activating it online' -f $lic.LicenseStatus)
    try {
      Start-Process -FilePath 'cscript.exe' -ArgumentList @('//B', '//NoLogo', (Join-Path $env:SystemRoot 'System32\slmgr.vbs'), '/ato') -WindowStyle Hidden
    } catch { Write-Log ('activation: ' + $_.Exception.Message) }
  }
}

# ---- self-update ---------------------------------------------------------------------------------
# The portal updates itself from GitHub at every start and offers the newest
# agent files. Fixes for Windows then reach this PC without making a new one.
function Get-PortalBytes([string]$Path) {
  $req = [System.Net.HttpWebRequest]::Create($PortalUrl + $Path)
  $req.Timeout = 30000
  $req.ReadWriteTimeout = 30000
  $req.Proxy = $null
  $req.Headers.Add('X-CloudPC-Agent', $script:Token)
  $resp = $req.GetResponse()
  try {
    $ms = New-Object System.IO.MemoryStream
    $resp.GetResponseStream().CopyTo($ms)
    return ,$ms.ToArray()
  } finally { $resp.Close() }
}

function Step-Update {
  if (-not $script:HttpOk) { return }
  $info = $null
  try { $info = Invoke-Portal 'GET' '/api/agent/latest' } catch { return }
  if (-not $info -or -not $info.version -or -not $info.files) { return }
  try { if ([version][string]$info.version -le [version]$AgentVersion) { return } } catch { return }
  $stage = Join-Path $Root 'update'
  New-Item -ItemType Directory -Force -Path $stage | Out-Null
  $names = @()
  foreach ($p in $info.files.PSObject.Properties) {
    $name = [string]$p.Name
    if ($name -notmatch '^[A-Za-z0-9._-]+$') { return }
    $bytes = Get-PortalBytes ('/api/agent/file/' + $name)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $hash = ([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '')
    if ($hash -ne [string]$p.Value) { Write-Log ('update: ' + $name + ' did not download correctly'); return }
    [IO.File]::WriteAllBytes((Join-Path $stage $name), $bytes)
    $names += $name
  }
  # Only switch to an agent that PowerShell can at least read.
  $tokens = $null
  $errs = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile((Join-Path $stage 'agent.ps1'), [ref]$tokens, [ref]$errs)
  if ($errs -and $errs.Count -gt 0) { Write-Log ('update: the new agent has an error: ' + $errs[0].Message); return }
  foreach ($name in $names) {
    $dest = Join-Path $Root $name
    if (Test-Path -LiteralPath $dest) { Copy-Item -LiteralPath $dest -Destination ($dest + '.prev') -Force }
    Copy-Item -LiteralPath (Join-Path $stage $name) -Destination $dest -Force
  }
  Write-Log ('Updating the agent from {0} to {1}' -f $AgentVersion, $info.version)
  $mutex.ReleaseMutex()
  $mutex.Dispose()
  & schtasks.exe /Run /TN 'CloudPC Agent' | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Start-Process -FilePath 'wscript.exe' -ArgumentList @('//B', '//NoLogo', (Join-Path $Root 'agent.vbs'))
  }
  exit 0
}

# ---- resume an interrupted first-start setup ------------------------------------------------------------
function Step-Setup {
  if (Test-Path -LiteralPath $DoneFlag) { return }
  $m = $null
  if ([System.Threading.Mutex]::TryOpenExisting('Global\CloudPCSetup', [ref]$m)) { $m.Dispose(); return }
  $setup = Join-Path $Root 'setup.ps1'
  if (-not (Test-Path -LiteralPath $setup)) { return }
  Write-Log 'Resuming the Cloud PC setup'
  Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $setup, '-Resume')
}

# ==================================================================================================
Write-Log ('Cloud PC agent {0} started' -f $AgentVersion)
Update-Builtins
$lastBeat = [DateTime]::MinValue
$lastSetupCheck = Get-Date
$lastLicense = [DateTime]::MinValue
$lastUpdate = (Get-Date).AddSeconds(-150)
Read-Token
while ($true) {
  try { Step-Commands } catch { Write-Log ('commands: ' + $_.Exception.Message) }
  try { Step-Clipboard } catch { }
  try { Step-Installs } catch { Write-Log ('installs: ' + $_.Exception.Message) }
  if (((Get-Date) - $lastBeat).TotalSeconds -ge 4) {
    try { Write-Heartbeat } catch { Write-Log ('heartbeat: ' + $_.Exception.Message) }
    $lastBeat = Get-Date
  }
  $licenseEvery = 600
  if ($script:License -and $script:License.status -ne 1) { $licenseEvery = 180 }
  if (((Get-Date) - $lastLicense).TotalSeconds -ge $licenseEvery) {
    try { Step-License } catch { }
    $lastLicense = Get-Date
  }
  if (((Get-Date) - $lastUpdate).TotalSeconds -ge 180) {
    try { Step-Update } catch { Write-Log ('update: ' + $_.Exception.Message) }
    $lastUpdate = Get-Date
  }
  if (((Get-Date) - $lastSetupCheck).TotalSeconds -ge 90) {
    try { Step-Setup } catch { }
    $lastSetupCheck = Get-Date
  }
  Start-Sleep -Milliseconds 700
}
