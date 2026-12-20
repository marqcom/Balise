# Installs (or reinstalls) the latest Balise on Windows, without the SmartScreen "Unknown publisher" warning.
#   irm https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-windows.ps1 | iex
#
# Why it works: a file downloaded by PowerShell is not tagged as "from the Internet" (no Mark of the Web),
# so SmartScreen does not stop the installer. Later updates go through Balise's built-in updater,
# which does not tag its downloads either. No administrator rights are needed.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repo = 'marqcom/Balise'

function Stop-Install($msg) { Write-Host "Error: $msg" -ForegroundColor Red; exit 1 }

if (-not [Environment]::Is64BitOperatingSystem) { Stop-Install 'Balise needs 64-bit Windows.' }

if (Get-Process -Name balise -ErrorAction SilentlyContinue) {
  Write-Host 'Balise is running: quit it (right-click its tray icon > Quit), then run this command again.' -ForegroundColor Yellow
  exit 1
}

if ($env:BALISE_INSTALLER) {
  # Test of a version that is not published yet (installer already downloaded).
  $setup = $env:BALISE_INSTALLER
  $version = 'test'
} else {
  Write-Host 'Looking for the latest version of Balise...'
  $meta = Invoke-RestMethod "https://github.com/$repo/releases/latest/download/latest.json"
  $version = $meta.version
  $url = $meta.platforms.'windows-x86_64-nsis'.url
  if (-not $url) { $url = $meta.platforms.'windows-x86_64'.url }
  if (-not $url -or $url -notlike "https://github.com/$repo/releases/download/*") { Stop-Install 'download address not found.' }
  $dir = Join-Path $env:TEMP ('balise-install-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $dir | Out-Null
  $setup = Join-Path $dir 'Balise-setup.exe'
  Write-Host "Downloading Balise $version..."
  Invoke-WebRequest -Uri $url -OutFile $setup -UseBasicParsing
}

Write-Host "Installing Balise $version..."
$p = Start-Process -FilePath $setup -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { Stop-Install "the installer stopped (code $($p.ExitCode))." }
if ($dir) { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }

$exe = Join-Path $env:LOCALAPPDATA 'Balise\balise.exe'
if (-not (Test-Path $exe)) { Stop-Install 'Balise was not found after installation.' }
Write-Host "Balise $version is installed. It will update itself from now on." -ForegroundColor Green
if (-not $env:BALISE_NO_OPEN) { Start-Process $exe }
