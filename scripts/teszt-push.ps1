# Tavern push próba Windowson (asztali „Tavern teszt” mappa › „Push próba”; 2026-12-09, a felhasználó kérése: a telefonos
# értesítést élesítés előtt kipróbálni). Mint a teszt-inditas.ps1, de éles builddel (a nyilvános service worker csak így
# fut) és TEST_PUSH=1-gyel (lib/testEnv.js): az értesítés kimegy, de csak a tesztben feliratkozott eszközökre (a tesztbe
# másolt adatok között nincs valódi feliratkozás). Külön port (3101) és build-mappa (.next-push), a tesztkörnyezettel
# együtt is futhat. -NoOpen: nem nyit böngészőt. Chrome-ban vagy Edge-ben: az értesítés a Windows jobb alsó sarkában jelenik meg.
param([switch]$NoOpen)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = 'Tavern push próba'

$Repo = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path (Join-Path $env:APPDATA 'TavernTeszt') 'env'
$Port = 3101
$Url = "http://localhost:$Port/admin"

function Wait-Close { Write-Host ''; Read-Host 'Nyomj Entert a bezáráshoz' | Out-Null; exit 1 }

Write-Host "Tavern push próba – $Url"
Write-Host 'Leállítás: zárd be ezt az ablakot (vagy Ctrl+C).'
Write-Host ''
if (-not (Test-Path $EnvFile)) {
  Write-Host 'Még nincs beállítva a tesztkörnyezet: előbb indítsd el egyszer az „1. Indítás” ikont.'
  Wait-Close
}
$cfg = @{}
foreach ($line in [IO.File]::ReadAllLines($EnvFile)) {
  if ($line -match '^\s*([A-Z_][A-Z0-9_]*)\s*=(.*)$') {
    $v = $Matches[2].Trim()
    if ($v.Length -ge 2 -and (($v[0] -eq '"' -and $v[-1] -eq '"') -or ($v[0] -eq "'" -and $v[-1] -eq "'"))) { $v = $v.Substring(1, $v.Length - 2) }
    $cfg[$Matches[1]] = $v
  }
}
if (-not $cfg['MONGODB_URI'] -or $cfg['TEST_ENV'] -ne '1' -or -not $cfg['MONGODB_DB'] -or $cfg['MONGODB_DB'] -eq 'Tavern') {
  Write-Host 'A beállítófájl hiányos (MONGODB_URI, TEST_ENV=1, MONGODB_DB=TavernTeszt kell): előbb az „1. Indítás” ikon.'
  Wait-Close
}

# ha már fut egy push próba, leállítjuk (a mostani kóddal épül újra)
Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*teszt-push.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

foreach ($k in $cfg.Keys) { [Environment]::SetEnvironmentVariable($k, $cfg[$k], 'Process') }
$env:TEST_PUSH = '1'
$env:TEST_LOCAL = '1'
$env:NODE_ENV = 'production'
$env:NEXT_DIST_DIR = '.next-push'
foreach ($k in 'CALENDAR_URL', 'APP_URL', 'NEXT_PUBLIC_SITE_URL') { if (-not $cfg[$k]) { [Environment]::SetEnvironmentVariable($k, "http://localhost:$Port", 'Process') } }
Set-Location $Repo

Write-Host 'Éles build készül (néhány perc)…'
& node node_modules/next/dist/bin/next build
if ($LASTEXITCODE -ne 0) { Write-Host ''; Write-Host 'A build nem sikerült (a hiba fent látszik).'; Wait-Close }

$server = Start-Process node -ArgumentList 'node_modules/next/dist/bin/next', 'start', '-p', "$Port" -NoNewWindow -PassThru
try {
  $ready = $false
  for ($i = 0; $i -lt 120 -and -not $server.HasExited; $i++) {
    try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 30 -MaximumRedirection 0 -ErrorAction Stop | Out-Null; $ready = $true; break }
    catch { if ($_.Exception.Response) { $ready = $true; break } }
    Start-Sleep 1
  }
  if ($ready) {
    Write-Host ''
    Write-Host "Fut: $Url"
    Write-Host 'Kipróbálás:'
    Write-Host '  1. Lépj be a tesztfiókkal.'
    Write-Host '  2. Szervezői értesítés: Továbbiak › Fiók › Telefonos értesítés › bekapcsolás (azonnal jön egy próbaértesítés).'
    Write-Host '  3. Látogatói értesítés: a naptár alján „Értesítések” › bolt és játék › bekapcsolás.'
    Write-Host '  4. Küldés: Továbbiak › Értesítés küldése (előbb „Próba a saját telefonomra”, utána a látogatóknak).'
    if (-not $NoOpen) { Start-Process $Url }
  }
  Wait-Process -Id $server.Id
} finally {
  Write-Host ''; Write-Host 'Leállítás…'
  cmd.exe /c "taskkill /T /F /PID $($server.Id) >nul 2>&1"
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}
