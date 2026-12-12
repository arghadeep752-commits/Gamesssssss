<#
  Installs one app for the Cloud PC agent, in the background.
    -Kind choco         -Packages blender[,other]
    -Kind unity-module  -Modules android,android-sdk-ndk-tools,android-open-jdk
  Exit code 0 means installed.
#>
param(
  [string]$Kind,
  [string]$Packages = '',
  [string]$Modules = '',
  [string]$Log = 'C:\CloudPC\logs\install.log'
)
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13 } catch { }
Start-Transcript -LiteralPath $Log -Append | Out-Null

$Choco = 'C:\ProgramData\chocolatey\bin\choco.exe'
$HubExe = 'C:\Program Files\Unity Hub\Unity Hub.exe'
$EditorRoot = 'C:\Program Files\Unity\Hub\Editor'

function Exit-With([int]$Code, [string]$Message) {
  Write-Output $Message
  Stop-Transcript | Out-Null
  exit $Code
}

if ($Kind -eq 'choco') {
  if (-not (Test-Path -LiteralPath $Choco)) {
    Write-Output 'Installing Chocolatey'
    $env:chocolateyUseWindowsCompression = 'true'
    try {
      Invoke-Expression ((New-Object System.Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))
    } catch { Exit-With 2 ('Chocolatey could not be installed: ' + $_.Exception.Message) }
  }
  $pkgs = @($Packages.Split(',') | Where-Object { $_ })
  if (-not $pkgs.Count) { Exit-With 2 'Nothing to install' }
  & $Choco install @pkgs -y --no-progress --limit-output --ignore-detected-reboot
  $code = $LASTEXITCODE
  if (@(0, 1641, 3010) -contains $code) { Exit-With 0 'Installed' }
  Exit-With $code ('choco exit code ' + $code)
}

if ($Kind -eq 'unity-module') {
  if (-not (Test-Path -LiteralPath $HubExe)) { Exit-With 2 'Unity Hub is not installed' }
  $editor = Get-ChildItem -LiteralPath $EditorRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'Editor\Unity.exe') } |
    Sort-Object Name -Descending | Select-Object -First 1
  if (-not $editor) { Exit-With 2 'No Unity editor is installed' }
  $mods = @($Modules.Split(',') | Where-Object { $_ })
  $hubArgs = @('--', '--headless', 'install-modules', '--version', $editor.Name, '--module') + $mods + @('--childModules')
  Write-Output ('Unity Hub: ' + ($hubArgs -join ' '))
  $p = Start-Process -FilePath $HubExe -ArgumentList $hubArgs -PassThru -WindowStyle Hidden
  if (-not $p.WaitForExit(150 * 60 * 1000)) { try { $p.Kill() } catch { }; Exit-With 3 'Timed out' }
  $engines = Join-Path $editor.FullName 'Editor\Data\PlaybackEngines'
  $checks = @{ 'android' = 'AndroidPlayer'; 'webgl' = 'WebGLSupport'; 'windows-il2cpp' = 'windowsstandalonesupport'; 'linux-il2cpp' = 'LinuxStandaloneSupport' }
  foreach ($m in $mods) {
    if ($checks.ContainsKey($m) -and -not (Test-Path -LiteralPath (Join-Path $engines $checks[$m]))) {
      Exit-With 4 ('Module not found after install: ' + $m)
    }
  }
  if ($mods -contains 'android-sdk-ndk-tools') {
    for ($i = 0; $i -lt 60 -and -not (Test-Path -LiteralPath (Join-Path $engines 'AndroidPlayer\SDK')); $i++) { Start-Sleep -Seconds 5 }
  }
  Exit-With 0 'Installed'
}

Exit-With 2 ('Unknown kind ' + $Kind)
