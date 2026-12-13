<#
  Cloud PC first-start setup (Windows PowerShell 5.1).

  Runs once inside Windows right after it installs, and again if it was
  interrupted. It tunes Windows for a cloud PC, starts the Cloud PC agent,
  and installs Unity Hub, the newest Unity 6 LTS editor, VS Code, Git and
  7-Zip. Progress goes to \\host.lan\Data\.cloudpc\setup.json, which the
  Cloud PC app shows on its status screen.
#>
param([switch]$Resume)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
}

$Root = 'C:\CloudPC'
$ShareRoot = '\\host.lan\Data'
$StateDir = Join-Path $ShareRoot '.cloudpc'
$LogFile = Join-Path $Root 'setup.log'
$Downloads = Join-Path $Root 'downloads'
$DoneFlag = Join-Path $Root 'setup.done'
$HubExe = 'C:\Program Files\Unity Hub\Unity Hub.exe'
$EditorRoot = 'C:\Program Files\Unity\Hub\Editor'
$Choco = 'C:\ProgramData\chocolatey\bin\choco.exe'
$Utf8 = New-Object System.Text.UTF8Encoding($false)

New-Item -ItemType Directory -Force -Path $Root, $Downloads | Out-Null

# Only one setup at a time (the agent restarts an interrupted setup).
$mutex = New-Object System.Threading.Mutex($false, 'Global\CloudPCSetup')
if (-not $mutex.WaitOne(0)) { Write-Host 'Cloud PC setup is already running.'; exit 0 }

function Write-Log([string]$Message) {
  $line = '{0}  {1}' -f (Get-Date -Format 'HH:mm:ss'), $Message
  Write-Host $line
  try { Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8 } catch { }
  # A copy in the shared folder lets the portal (and the tests) show what happened.
  try { Add-Content -LiteralPath (Join-Path $StateDir 'setup.log') -Value $line -Encoding UTF8 } catch { }
}

# ---- progress state ------------------------------------------------------------
$State = [ordered]@{
  state    = 'running'
  step     = 'windows'
  message  = 'Starting the Cloud PC setup'
  progress = $null
  steps    = [ordered]@{ windows = 'pending'; hub = 'pending'; editor = 'pending'; apps = 'pending' }
  errors   = @()
  unity    = [ordered]@{ version = $null; changeset = $null; path = $null }
  started  = (Get-Date).ToUniversalTime().ToString('o')
  updated  = $null
  finished = $null
}

# Pick up where an interrupted run stopped.
$previous = Join-Path $Root 'setup.json'
if (Test-Path -LiteralPath $previous) {
  try {
    $old = Get-Content -LiteralPath $previous -Raw | ConvertFrom-Json
    foreach ($k in @('windows', 'hub', 'editor', 'apps')) {
      $v = $old.steps.$k
      if ($v -eq 'done' -or $v -eq 'warning') { $State.steps[$k] = $v }
    }
    if ($old.unity.version) { $State.unity.version = $old.unity.version; $State.unity.changeset = $old.unity.changeset }
    if ($old.started) { $State.started = $old.started }
  } catch { }
}

function Save-State {
  $State.updated = (Get-Date).ToUniversalTime().ToString('o')
  $json = $State | ConvertTo-Json -Depth 6 -Compress
  try { [IO.File]::WriteAllText((Join-Path $Root 'setup.json'), $json, $Utf8) } catch { }
  try {
    if (-not (Test-Path -LiteralPath $StateDir)) { New-Item -ItemType Directory -Force -Path $StateDir | Out-Null }
    $tmp = Join-Path $StateDir ('setup.' + [guid]::NewGuid().ToString('N') + '.tmp')
    [IO.File]::WriteAllText($tmp, $json, $Utf8)
    Move-Item -LiteralPath $tmp -Destination (Join-Path $StateDir 'setup.json') -Force
  } catch {
    Write-Log ('Could not write the shared status: ' + $_.Exception.Message)
  }
}

function Set-Step([string]$Id, [string]$StepState, [string]$Message, $Progress = $null) {
  if ($Id) {
    $State.step = $Id
    if ($StepState) { $State.steps[$Id] = $StepState }
  }
  if ($Message) { $State.message = $Message; Write-Log $Message }
  $State.progress = $Progress
  Save-State
}

function Add-Problem([string]$Message) {
  Write-Log ('PROBLEM: ' + $Message)
  $State.errors = @($State.errors) + @($Message)
  Save-State
}

# ---- helpers ---------------------------------------------------------------------
function Get-DirBytes([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return 0 }
  try {
    $sum = (Get-ChildItem -LiteralPath $Path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
    if ($sum) { return [double]$sum } else { return 0 }
  } catch { return 0 }
}

function Format-GB([double]$Bytes) { return ('{0:N1} GB' -f ($Bytes / 1GB)) }

# Downloads with curl.exe (built into Windows) so big files resume and retry.
function Get-File([string]$Url, [string]$Dest, [string]$Label, [double]$Expected = 0, [string]$StepId = '', [double]$From = 0, [double]$To = 1) {
  for ($attempt = 1; $attempt -le 4; $attempt++) {
    $curlArgs = @('-L', '--fail', '--silent', '--show-error', '--retry', '5', '--retry-delay', '5', '--retry-all-errors',
                  '--connect-timeout', '30', '-C', '-', '-o', ('"' + $Dest + '"'), ('"' + $Url + '"'))
    $p = Start-Process -FilePath 'curl.exe' -ArgumentList $curlArgs -NoNewWindow -PassThru
    # Windows PowerShell only keeps ExitCode if the process handle is opened right away.
    $null = $p.Handle
    while (-not $p.HasExited) {
      Start-Sleep -Seconds 3
      if ($Expected -gt 0 -and (Test-Path -LiteralPath $Dest)) {
        $have = (Get-Item -LiteralPath $Dest).Length
        $frac = [Math]::Min(1.0, $have / $Expected)
        Set-Step $StepId '' ('Downloading {0}: {1} of {2}' -f $Label, (Format-GB $have), (Format-GB ([Math]::Max($have, $Expected)))) ($From + ($To - $From) * $frac)
      }
    }
    $p.WaitForExit()
    $code = $p.ExitCode
    $have = 0
    if (Test-Path -LiteralPath $Dest) { $have = (Get-Item -LiteralPath $Dest).Length }
    if ($code -eq 0 -and $have -gt 100KB) { return }
    Write-Log ('Download of {0} failed (curl exit {1}, {2} bytes), attempt {3}' -f $Label, $code, $have, $attempt)
    Start-Sleep -Seconds (10 * $attempt)
  }
  throw ('Could not download ' + $Label)
}

function Invoke-Quiet([string]$File, [string[]]$Arguments, [int]$TimeoutMinutes = 60) {
  $p = Start-Process -FilePath $File -ArgumentList $Arguments -PassThru -WindowStyle Hidden
  $null = $p.Handle
  if (-not $p.WaitForExit($TimeoutMinutes * 60 * 1000)) {
    try { $p.Kill() } catch { }
    throw ('{0} did not finish in {1} minutes' -f (Split-Path $File -Leaf), $TimeoutMinutes)
  }
  return $p.ExitCode
}

function Set-Reg([string]$Path, [string]$Name, $Value, [string]$Type = 'DWord') {
  try {
    if (-not (Test-Path -LiteralPath $Path)) { New-Item -Path $Path -Force | Out-Null }
    New-ItemProperty -LiteralPath $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null
  } catch { Write-Log ('Registry {0}\{1}: {2}' -f $Path, $Name, $_.Exception.Message) }
}

function Invoke-Safely([string]$What, [scriptblock]$Block) {
  try { & $Block } catch { Write-Log ('{0}: {1}' -f $What, $_.Exception.Message) }
}

function New-Shortcut([string]$Path, [string]$Target, [string]$Arguments = '', [string]$Icon = '', [string]$WorkDir = '') {
  try {
    $shell = New-Object -ComObject WScript.Shell
    $lnk = $shell.CreateShortcut($Path)
    $lnk.TargetPath = $Target
    if ($Arguments) { $lnk.Arguments = $Arguments }
    if ($Icon) { $lnk.IconLocation = $Icon }
    if ($WorkDir) { $lnk.WorkingDirectory = $WorkDir }
    $lnk.Save()
  } catch { Write-Log ('Shortcut {0}: {1}' -f $Path, $_.Exception.Message) }
}

# ---- 1. Windows tuned for a cloud PC ------------------------------------------------
# The Windows evaluation has to be activated online once. Until it is, the
# Windows License Monitoring Service turns Windows off about an hour after it
# starts. The answer file skips automatic activation, so do it here.
$WindowsAppId = '55c92734-d682-4d71-983e-d6ec3f16059f'
function Get-WindowsLicense {
  try {
    return Get-CimInstance -ClassName SoftwareLicensingProduct -ErrorAction Stop `
      -Filter ("ApplicationID='{0}' AND PartialProductKey IS NOT NULL" -f $WindowsAppId) | Select-Object -First 1
  } catch { return $null }
}

function Enable-WindowsLicense {
  for ($i = 1; $i -le 3; $i++) {
    $lic = Get-WindowsLicense
    if ($lic -and $lic.LicenseStatus -eq 1) {
      Write-Log ('Windows is activated: {0} ({1} days left)' -f $lic.Name, [int]($lic.GracePeriodRemaining / 1440))
      return
    }
    try {
      $p = Start-Process -FilePath 'cscript.exe' -ArgumentList @('//B', '//NoLogo', (Join-Path $env:SystemRoot 'System32\slmgr.vbs'), '/ato') -PassThru -WindowStyle Hidden
      $null = $p.Handle
      $null = $p.WaitForExit(180000)
    } catch { Write-Log ('Activation: ' + $_.Exception.Message) }
    Start-Sleep -Seconds (5 * $i)
  }
  $lic = Get-WindowsLicense
  if ($lic -and $lic.LicenseStatus -eq 1) {
    Write-Log ('Windows is activated: {0} ({1} days left)' -f $lic.Name, [int]($lic.GracePeriodRemaining / 1440))
    return
  }
  $status = 'unknown'
  if ($lic) { $status = $lic.LicenseStatus }
  Add-Problem ('Windows could not be activated online yet (status {0}). Until it is, it restarts about once an hour; the Cloud PC agent keeps trying.' -f $status)
}

function Set-WindowsTuning {
  Invoke-Safely 'activation' { Enable-WindowsLicense }
  # Never sleep, lock or hibernate: the PC is used through the app.
  Invoke-Safely 'power' {
    & powercfg.exe /setactive SCHEME_MIN | Out-Null
    & powercfg.exe /change standby-timeout-ac 0 | Out-Null
    & powercfg.exe /change monitor-timeout-ac 0 | Out-Null
    & powercfg.exe /change hibernate-timeout-ac 0 | Out-Null
    & powercfg.exe /hibernate off | Out-Null
    & powercfg.exe /setacvalueindex SCHEME_CURRENT SUB_NONE CONSOLELOCK 0 | Out-Null
  }
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Personalization' 'NoLockScreen' 1
  Set-Reg 'HKCU:\Control Panel\Desktop' 'ScreenSaveActive' '0' 'String'
  Set-Reg 'HKCU:\Control Panel\Desktop' 'ScreenSaverIsSecure' '0' 'String'

  # Windows Update off: it would use gigabytes of disk and your free hours.
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' 'NoAutoUpdate' 1
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate' 'DoNotConnectToWindowsUpdateInternetLocations' 1
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DeliveryOptimization' 'DODownloadMode' 0
  foreach ($svc in @('wuauserv', 'UsoSvc', 'SysMain', 'WSearch', 'DiagTrack')) {
    Invoke-Safely ('service ' + $svc) {
      Stop-Service -Name $svc -Force -ErrorAction SilentlyContinue
      Set-Service -Name $svc -StartupType Disabled -ErrorAction Stop
    }
  }

  # Lighter graphics: fewer screen changes means a faster, smoother stream.
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\VisualEffects' 'VisualFXSetting' 3
  Set-Reg 'HKCU:\Control Panel\Desktop' 'UserPreferencesMask' ([byte[]](0x90, 0x12, 0x03, 0x80, 0x10, 0x00, 0x00, 0x00)) 'Binary'
  Set-Reg 'HKCU:\Control Panel\Desktop' 'FontSmoothing' '2' 'String'
  Set-Reg 'HKCU:\Control Panel\Desktop' 'DragFullWindows' '0' 'String'
  Set-Reg 'HKCU:\Control Panel\Desktop\WindowMetrics' 'MinAnimate' '0' 'String'
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' 'TaskbarAnimations' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' 'ListviewShadow' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' 'ListviewAlphaSelect' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' 'LaunchTo' 1
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' 'TaskbarAl' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\DWM' 'EnableAeroPeek' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' 'EnableTransparency' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' 'AppsUseLightTheme' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' 'SystemUsesLightTheme' 0
  # A plain dark wallpaper compresses far better than a photo.
  Set-Reg 'HKCU:\Control Panel\Desktop' 'WallPaper' '' 'String'
  Set-Reg 'HKCU:\Control Panel\Colors' 'Background' '12 18 32' 'String'
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Wallpapers' 'BackgroundType' 1
  # This PC, Documents and the network share on the desktop.
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\HideDesktopIcons\NewStartPanel' '{20D04FE0-3AEA-1069-A2D8-08002B30309D}' 0
  # No tips, suggestions or first-run pages.
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager' 'SubscribedContent-338389Enabled' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager' 'SystemPaneSuggestionsEnabled' 0
  Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\UserProfileEngagement' 'ScoobeSystemSettingEnabled' 0
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' 'HideFirstRunExperience' 1
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' 'StartupBoostEnabled' 0
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' 'BackgroundModeEnabled' 0
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' 'ShowRecommendationsEnabled' 0
  Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' 'DefaultBrowserSettingEnabled' 0
  # The shared folder is also written from outside Windows (the app's uploads,
  # commands for the agent): never trust a cached listing of it.
  Invoke-Safely 'smb client' {
    Set-SmbClientConfiguration -DirectoryCacheLifetime 0 -FileInfoCacheLifetime 0 -FileNotFoundCacheLifetime 0 -Confirm:$false -Force | Out-Null
  }
  # Long paths help Unity packages and Git.
  Set-Reg 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' 'LongPathsEnabled' 1

  # Antivirus scans slow Unity down a lot: skip Unity, projects and the shared folder.
  Invoke-Safely 'defender' {
    Add-MpPreference -ExclusionPath @('C:\Program Files\Unity', 'C:\Program Files\Unity Hub', 'C:\CloudPC',
      (Join-Path $env:USERPROFILE 'Unity Projects'), (Join-Path $env:LOCALAPPDATA 'Unity'), (Join-Path $env:APPDATA 'UnityHub'),
      'Z:\', '\\host.lan\Data')
    Add-MpPreference -ExclusionProcess @('Unity.exe', 'Unity Hub.exe', 'UnityShaderCompiler.exe', 'bee_backend.exe', 'Code.exe')
    Set-MpPreference -ScanScheduleDay 8 -DisableScanningNetworkFiles $true -SubmitSamplesConsent 2
  }

  # A projects folder that Unity Hub can use.
  New-Item -ItemType Directory -Force -Path (Join-Path $env:USERPROFILE 'Unity Projects') | Out-Null

  # Apply the visual settings without signing out.
  Invoke-Safely 'refresh' {
    & rundll32.exe 'user32.dll,UpdatePerUserSystemParameters' 1 True
  }
}

# ---- 2. Cloud PC agent (screen size, clipboard, app installs, status) ------------------
function Install-Agent {
  $vbs = Join-Path $Root 'agent.vbs'
  $tr = 'wscript.exe //B //NoLogo ' + $vbs
  & schtasks.exe /Create /TN 'CloudPC Agent' /TR $tr /SC ONLOGON /RL HIGHEST /F | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Log 'Scheduled task failed, using the Startup folder for the agent'
    $startup = [Environment]::GetFolderPath('Startup')
    New-Shortcut (Join-Path $startup 'Cloud PC agent.lnk') 'wscript.exe' ('//B //NoLogo ' + $vbs)
  }
  # Start it now (it keeps itself to one instance).
  Start-Process -FilePath 'wscript.exe' -ArgumentList @('//B', '//NoLogo', $vbs)
}

# ---- 3. Unity Hub -----------------------------------------------------------------------
# Unity moved its Hub downloads to versioned links (the old UnityHubSetup.exe
# link now fails). Try these in order; the first that answers is used. A known
# checksum is checked when there is one.
$HubSources = @(
  @{ url = 'https://public-cdn.cloud.unity3d.com/hub/prod/UnityHubSetup-x64.exe'; sha256 = '' },
  @{ url = 'https://public-cdn.cloud.unity3d.com/hub/prod/3.22.4/UnityHubSetup-3.22.4-x64.exe'; sha256 = '' },
  @{ url = 'https://public-cdn.cloud.unity3d.com/hub/prod/3.21.2/UnityHubSetup-3.21.2-x64.exe'; sha256 = '157651a69f6cad252b38630714f0a24e8267ab89959164b000980d0a31bcabe1' },
  @{ url = 'https://public-cdn.cloud.unity3d.com/hub/prod/UnityHubSetup.exe'; sha256 = '' }
)

# Quick check that a download link answers (fetches only its first kilobyte).
function Test-Url([string]$Url) {
  try {
    $p = Start-Process -FilePath 'curl.exe' -NoNewWindow -PassThru -ArgumentList @('-s', '-L', '--fail',
      '--connect-timeout', '15', '--max-time', '40', '-r', '0-1023', '-o', 'NUL', ('"' + $Url + '"'))
    $null = $p.Handle
    if (-not $p.WaitForExit(60000)) { try { $p.Kill() } catch { }; return $false }
    return ($p.ExitCode -eq 0)
  } catch { return $false }
}

function Install-UnityHub {
  if (Test-Path -LiteralPath $HubExe) { Write-Log 'Unity Hub is already installed'; return }
  $setup = Join-Path $Downloads 'UnityHubSetup.exe'
  $src = $null
  foreach ($c in $HubSources) {
    if (Test-Url $c.url) { $src = $c; break }
    Write-Log ('Unity Hub is not available at ' + $c.url)
  }
  if (-not $src) { throw 'None of the Unity Hub download links work right now' }
  Write-Log ('Downloading Unity Hub from ' + $src.url)
  Get-File $src.url $setup 'Unity Hub' 120MB 'hub' 0 0.7
  if ($src.sha256) {
    $hash = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash
    if ($hash -ne $src.sha256) {
      Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
      throw ('The Unity Hub download is damaged (checksum ' + $hash + ')')
    }
  }
  Set-Step 'hub' 'running' 'Installing Unity Hub' 0.8
  $code = Invoke-Quiet $setup @('/S') 20
  for ($i = 0; $i -lt 60 -and -not (Test-Path -LiteralPath $HubExe); $i++) { Start-Sleep -Seconds 2 }
  if (-not (Test-Path -LiteralPath $HubExe)) { throw ('Unity Hub did not install (exit ' + $code + ')') }
  Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
}

# ---- 4. Unity editor (newest Unity 6 LTS) -------------------------------------------------
function ConvertTo-Bytes($Value) {
  if ($null -eq $Value) { return 0.0 }
  if ($Value -is [ValueType] -or $Value -is [string]) { return [double]$Value }
  $n = [double]$Value.value
  switch -Regex ([string]$Value.unit) {
    '^KILO' { return $n * 1KB }
    '^MEGA' { return $n * 1MB }
    '^GIGA' { return $n * 1GB }
    default { return $n }
  }
}

function Get-UnityRelease {
  $api = 'https://services.api.unity.com/unity/editor/release/v1/releases?stream=LTS&platform=WINDOWS&architecture=X86_64&limit=25&order=RELEASE_DATE_DESC'
  for ($i = 1; $i -le 3; $i++) {
    try {
      $res = Invoke-RestMethod -Uri $api -UseBasicParsing -TimeoutSec 60
      $pick = $res.results | Where-Object { $_.version -like '6000.*' } | Select-Object -First 1
      if ($pick) {
        $dl = $pick.downloads | Where-Object { $_.platform -eq 'WINDOWS' -and $_.architecture -eq 'X86_64' } | Select-Object -First 1
        return [ordered]@{
          version = [string]$pick.version; changeset = [string]$pick.shortRevision
          url = [string]$dl.url; download = (ConvertTo-Bytes $dl.downloadSize); installed = (ConvertTo-Bytes $dl.installedSize)
        }
      }
    } catch { Write-Log ('Unity release list: ' + $_.Exception.Message) }
    Start-Sleep -Seconds (5 * $i)
  }
  # Known good fallback (Unity 6.3 LTS) if the release list is unreachable.
  return [ordered]@{
    version = '6000.3.25f1'; changeset = 'e1dba0a9aba4'
    url = 'https://download.unity3d.com/download_unity/e1dba0a9aba4/Windows64EditorInstaller/UnitySetup64-6000.3.25f1.exe'
    download = 4201959888; installed = 8419053868
  }
}

function Test-Editor([string]$Version) {
  return (Test-Path -LiteralPath (Join-Path $EditorRoot ($Version + '\Editor\Unity.exe')))
}

function Install-UnityEditor {
  $rel = Get-UnityRelease
  $State.unity.version = $rel.version
  $State.unity.changeset = $rel.changeset
  $target = Join-Path $EditorRoot $rel.version
  if (Test-Editor $rel.version) {
    $State.unity.path = Join-Path $target 'Editor\Unity.exe'
    Write-Log ('Unity {0} is already installed' -f $rel.version)
    return
  }
  New-Item -ItemType Directory -Force -Path $EditorRoot | Out-Null

  # First choice: Unity Hub installs it, so the Hub knows the editor and can add modules later.
  $p = $null
  if (Test-Path -LiteralPath $HubExe) {
    Set-Step 'editor' 'running' ('Unity Hub is downloading Unity {0} ({1})' -f $rel.version, (Format-GB $rel.download)) 0.02
    try {
      try {
        Start-Process -FilePath $HubExe -ArgumentList @('--', '--headless', 'install-path', '--set', ('"' + $EditorRoot + '"')) -Wait -WindowStyle Hidden
      } catch { Write-Log ('install-path: ' + $_.Exception.Message) }
      $hubArgs = @('--', '--headless', 'install', '--version', $rel.version, '--changeset', $rel.changeset)
      $drive = New-Object System.IO.DriveInfo('C')
      $freeAtStart = [double]$drive.AvailableFreeSpace
      $total = [Math]::Max(1.0, $rel.download + $rel.installed)
      $p = Start-Process -FilePath $HubExe -ArgumentList $hubArgs -PassThru -WindowStyle Hidden
      $null = $p.Handle
      $start = Get-Date
      $lastUsed = 0.0
      $lastGrowth = Get-Date
      while (-not $p.HasExited) {
        Start-Sleep -Seconds 8
        $mins = ((Get-Date) - $start).TotalMinutes
        # DriveInfo reads the free space afresh on every call.
        $used = [Math]::Max(0.0, $freeAtStart - [double]$drive.AvailableFreeSpace)
        if ($used -gt $lastUsed + 20MB) { $lastUsed = $used; $lastGrowth = Get-Date }
        $frac = [Math]::Min(0.97, 0.02 + 0.95 * $used / $total)
        if ($used -lt $rel.download) {
          $msg = 'Downloading Unity {0}: {1} of {2}' -f $rel.version, (Format-GB $used), (Format-GB $rel.download)
        } else {
          $msg = 'Installing Unity {0} (about {1})' -f $rel.version, (Format-GB $rel.installed)
        }
        Set-Step 'editor' '' $msg $frac
        if (((Get-Date) - $lastGrowth).TotalMinutes -gt 6) { Write-Log 'Unity Hub stopped making progress'; break }
        if ($mins -gt 100) { Write-Log 'Unity Hub install took too long'; break }
      }
      if ($p.HasExited) {
        Write-Log ('Unity Hub finished the editor install (exit {0})' -f $p.ExitCode)
        # The Hub can return before the editor files are complete; wait for Unity.exe.
        for ($i = 0; $i -lt 30 -and -not (Test-Editor $rel.version); $i++) { Start-Sleep -Seconds 4 }
      }
    } catch { Write-Log ('Unity Hub install: ' + $_.Exception.Message) }
    # Never let a Hub install run on next to the installer below.
    if ($p -and -not $p.HasExited) { try { $p.Kill() } catch { } }
    if (-not (Test-Editor $rel.version)) {
      Get-Process -Name 'UnitySetup*', 'Unity Hub' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 5
    }
  } else {
    Write-Log 'Unity Hub is not installed, so the Unity installer is used for the editor'
  }

  if (-not (Test-Editor $rel.version)) {
    # Second choice: the editor's own installer.
    Write-Log 'Unity Hub could not install the editor, using the Unity installer instead'
    $setup = Join-Path $Downloads ('UnitySetup64-' + $rel.version + '.exe')
    Get-File $rel.url $setup ('Unity ' + $rel.version) $rel.download 'editor' 0.02 0.55
    Set-Step 'editor' '' ('Installing Unity {0} (this takes several minutes)' -f $rel.version) 0.6
    $code = Invoke-Quiet $setup @('/S', ('/D=' + $target)) 60
    Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
    if (-not (Test-Editor $rel.version)) { throw ('The Unity installer failed (exit ' + $code + ')') }
  }
  $State.unity.path = Join-Path $target 'Editor\Unity.exe'
  Set-Step 'editor' '' ('Unity {0} is installed' -f $rel.version) 1.0
}

# ---- 5. VS Code, Git, 7-Zip ------------------------------------------------------------------
function Install-Chocolatey {
  if (Test-Path -LiteralPath $Choco) { return $true }
  try {
    $env:chocolateyUseWindowsCompression = 'true'
    $script = (New-Object System.Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1')
    Invoke-Expression $script | Out-Null
  } catch { Write-Log ('Chocolatey: ' + $_.Exception.Message) }
  return (Test-Path -LiteralPath $Choco)
}

function Install-VSCode {
  if (Test-Path -LiteralPath 'C:\Program Files\Microsoft VS Code\Code.exe') { return }
  $setup = Join-Path $Downloads 'VSCodeSetup-x64.exe'
  Get-File 'https://update.code.visualstudio.com/latest/win32-x64/stable' $setup 'VS Code' 110MB 'apps' 0.02 0.3
  Set-Step 'apps' '' 'Installing VS Code' 0.35
  Invoke-Quiet $setup @('/VERYSILENT', '/NORESTART', '/MERGETASKS=!runcode,desktopicon,addcontextmenufiles,addcontextmenufolders,associatewithfiles,addtopath') 20 | Out-Null
  Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
  if (-not (Test-Path -LiteralPath 'C:\Program Files\Microsoft VS Code\Code.exe')) { throw 'VS Code did not install' }
}

function Install-GitAndZip {
  $haveGit = Test-Path -LiteralPath 'C:\Program Files\Git\cmd\git.exe'
  $haveZip = Test-Path -LiteralPath 'C:\Program Files\7-Zip\7zFM.exe'
  if ($haveGit -and $haveZip) { return }
  Set-Step 'apps' '' 'Installing Git and 7-Zip' 0.6
  if (Install-Chocolatey) {
    $pkgs = @()
    if (-not $haveGit) { $pkgs += 'git' }
    if (-not $haveZip) { $pkgs += '7zip' }
    Invoke-Quiet $Choco (@('install') + $pkgs + @('-y', '--no-progress', '--limit-output')) 30 | Out-Null
  }
  if (-not (Test-Path -LiteralPath 'C:\Program Files\Git\cmd\git.exe')) {
    Write-Log 'Installing Git from its GitHub release'
    $req = [Net.WebRequest]::Create('https://github.com/git-for-windows/git/releases/latest')
    $req.AllowAutoRedirect = $false
    $resp = $req.GetResponse()
    $loc = $resp.Headers['Location']
    $resp.Close()
    if ($loc -match '/tag/v(\d+\.\d+\.\d+)\.windows\.(\d+)') {
      $ver = $Matches[1]
      if ($Matches[2] -ne '1') { $ver = $ver + '.' + $Matches[2] }
      $tag = ($loc -split '/tag/')[1]
      $url = 'https://github.com/git-for-windows/git/releases/download/{0}/Git-{1}-64-bit.exe' -f $tag, $ver
      $setup = Join-Path $Downloads 'GitSetup.exe'
      Get-File $url $setup 'Git' 70MB 'apps' 0.6 0.8
      Invoke-Quiet $setup @('/VERYSILENT', '/NORESTART', '/NOCANCEL', '/SP-', '/SUPPRESSMSGBOXES') 20 | Out-Null
      Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
    }
  }
  if (-not (Test-Path -LiteralPath 'C:\Program Files\7-Zip\7zFM.exe')) {
    Write-Log 'Installing 7-Zip from 7-zip.org'
    $page = Invoke-WebRequest -Uri 'https://www.7-zip.org/download.html' -UseBasicParsing -TimeoutSec 60
    $m = [regex]::Match($page.Content, 'a/7z\d+-x64\.exe')
    if ($m.Success) {
      $setup = Join-Path $Downloads '7zSetup.exe'
      Get-File ('https://www.7-zip.org/' + $m.Value) $setup '7-Zip' 1.5MB 'apps' 0.8 0.9
      Invoke-Quiet $setup @('/S') 10 | Out-Null
      Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
    }
  }
  $missing = @()
  if (-not (Test-Path -LiteralPath 'C:\Program Files\Git\cmd\git.exe')) { $missing += 'Git' }
  if (-not (Test-Path -LiteralPath 'C:\Program Files\7-Zip\7zFM.exe')) { $missing += '7-Zip' }
  if ($missing.Count) { throw ('Not installed: ' + ($missing -join ', ')) }
}

# ---- 6. desktop ----------------------------------------------------------------------------------
function Set-Desktop {
  $desk = [Environment]::GetFolderPath('Desktop')
  $public = [Environment]::GetFolderPath('CommonDesktopDirectory')
  if (Test-Path -LiteralPath $HubExe) { New-Shortcut (Join-Path $desk 'Unity Hub.lnk') $HubExe '' ($HubExe + ',0') }
  $guide = Join-Path $Root 'Cloud PC guide.txt'
  if (Test-Path -LiteralPath $guide) { New-Shortcut (Join-Path $desk 'Cloud PC guide.lnk') 'notepad.exe' ('"' + $guide + '"') 'imageres.dll,76' }
  $projects = Join-Path $env:USERPROFILE 'Unity Projects'
  New-Shortcut (Join-Path $desk 'Unity Projects.lnk') $projects '' 'imageres.dll,3'
  # Hide the old Edge shortcut duplicates; keep one.
  foreach ($d in @($desk, $public)) {
    Get-ChildItem -LiteralPath $d -Filter 'Microsoft Edge*.lnk' -ErrorAction SilentlyContinue | Select-Object -Skip 1 | Remove-Item -Force -ErrorAction SilentlyContinue
  }
}

# ======================================================================================
Write-Log ('Cloud PC setup started' + $(if ($Resume) { ' (resuming)' } else { '' }))
Save-State

$steps = @(
  @{ id = 'windows'; label = 'Setting up Windows for the cloud'; block = { Set-WindowsTuning } },
  @{ id = 'hub';     label = 'Installing Unity Hub';              block = { Install-UnityHub } },
  @{ id = 'editor';  label = 'Installing the Unity 6 editor';     block = { Install-UnityEditor } },
  @{ id = 'apps';    label = 'Installing VS Code, Git and 7-Zip';  block = { Install-VSCode; Install-GitAndZip } }
)

# The agent first: the app can then change the screen size and show progress.
Invoke-Safely 'agent' { Install-Agent }

foreach ($s in $steps) {
  if ($State.steps[$s.id] -eq 'done') { continue }
  Set-Step $s.id 'running' $s.label 0.0
  try {
    & $s.block
    Set-Step $s.id 'done' ($s.label + ' - done') 1.0
  } catch {
    Add-Problem ('{0}: {1}' -f $s.label, $_.Exception.Message)
    Set-Step $s.id 'warning' ($s.label + ' - failed') $null
  }
}
Invoke-Safely 'desktop' { Set-Desktop }

Remove-Item -LiteralPath $Downloads -Recurse -Force -ErrorAction SilentlyContinue

$State.finished = (Get-Date).ToUniversalTime().ToString('o')
$failed = @($State.steps.Keys | Where-Object { $State.steps[$_] -ne 'done' })
if ($failed.Count -eq 0) {
  $State.state = 'done'
  Set-Step '' '' 'Your PC is ready' 1.0
} else {
  # Windows works; some extras are missing. The app shows what failed.
  $State.state = 'error'
  Set-Step '' '' ('Ready, but these did not install: ' + ($failed -join ', ')) 1.0
}
[IO.File]::WriteAllText($DoneFlag, (Get-Date).ToString('o'), $Utf8)

# Show Unity Hub so the first thing to do (sign in) is right there.
if (Test-Path -LiteralPath $HubExe) { Start-Process -FilePath $HubExe }
Write-Log 'Cloud PC setup finished'
# Give the space of the deleted downloads back to the host disk (takes a few minutes).
Invoke-Safely 'retrim' { Optimize-Volume -DriveLetter C -ReTrim -ErrorAction Stop | Out-Null }
$mutex.ReleaseMutex()
Start-Sleep -Seconds 5
