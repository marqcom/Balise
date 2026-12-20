# Installe (ou met à jour) Balise : compile, copie l'exécutable et crée les raccourcis.
# Usage : clic droit > Exécuter avec PowerShell, ou  powershell -ExecutionPolicy Bypass -File install.ps1 [-SkipBuild]
param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

if (-not $SkipBuild) {
    Push-Location $root
    if (-not (Test-Path "$root\node_modules")) { npm install }
    node scripts/vendor.mjs
    npx tauri build --no-bundle
    if ($LASTEXITCODE -ne 0) { throw "La compilation a échoué." }
    Pop-Location
}

$src = Join-Path $root 'src-tauri\target\release\balise.exe'
if (-not (Test-Path $src)) { throw "Exécutable introuvable : $src" }

$dest = Join-Path $env:LOCALAPPDATA 'Programs\Balise'
New-Item -ItemType Directory -Force $dest | Out-Null
# Ferme uniquement une ancienne copie de Balise installée à cet endroit (pour pouvoir la remplacer).
Get-Process Balise -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dest*" } | Stop-Process -Force
Start-Sleep -Milliseconds 400
$exe = Join-Path $dest 'Balise.exe'
Copy-Item $src $exe -Force

$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')

$shell = New-Object -ComObject WScript.Shell
foreach ($lnk in @((Join-Path $desktop 'Balise.lnk'), (Join-Path $programs 'Balise.lnk'))) {
    $s = $shell.CreateShortcut($lnk)
    $s.TargetPath = $exe
    $s.WorkingDirectory = $dest
    $s.IconLocation = "$exe,0"
    $s.Description = 'Balise - poste de pilotage pour assistants de code IA'
    $s.Save()
}
Write-Host "Balise installé : $exe" -ForegroundColor Green
Write-Host "Raccourcis créés sur le Bureau et dans le menu Démarrer."
