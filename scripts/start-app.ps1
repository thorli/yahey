<#
.SYNOPSIS
  Starts the editor (server with the built interface) on Windows.

.DESCRIPTION
  - installs the packages if node_modules is missing,
  - builds the interface and the server if the source is newer than the build (or with -Rebuild),
  - starts the server and opens the browser.
  If an instance of this editor already runs on the port, it is stopped and started again.
  Other programs on the port are left alone (unless you pass -Force).
  Stop it with Ctrl+C.

.PARAMETER Port
  Port of the server (default 8085).
.PARAMETER BindAddress
  Address the server listens on. Default 127.0.0.1 (this computer only).
  0.0.0.0 makes it reachable from the home network (no HTTPS, trusted networks only).
.PARAMETER DataDir
  Folder for the account, settings, draft and backups. Default: .\data, otherwise .\dev\data (if it exists).
.PARAMETER ConfigDir
  Config folder for a local connection (the folder with services.yaml and so on). Without it you set up the connection in the editor.
.PARAMETER NoBrowser
  Do not open the browser.
.PARAMETER Rebuild
  Always build the interface and the server again.
.PARAMETER DebugMode
  Developer mode: makes the debug views available (such as the raw generator output, the split view and technical hints).
  Alt+Shift+D switches them on in the browser. (Not called -Debug, because PowerShell uses that name itself.)
.PARAMETER Stop
  Only stop the instance on the port, start nothing.
.PARAMETER NoRestart
  Do not stop a running instance, abort with a message instead.
.PARAMETER Force
  Also stop another program that uses the port (its name and process number are shown first).

.EXAMPLE
  .\scripts\start-app.ps1
  .\scripts\start-app.ps1 -Port 8090 -NoBrowser
  .\scripts\start-app.ps1 -Stop
  .\scripts\start-app.ps1 -DebugMode
  .\scripts\start-app.ps1 -DataDir D:\yahey-data -ConfigDir D:\homepage\config
#>
[CmdletBinding()]
param(
  [int]$Port = 8085,
  [string]$BindAddress = '127.0.0.1',
  [string]$DataDir,
  [string]$ConfigDir,
  [switch]$NoBrowser,
  [switch]$Rebuild,
  [switch]$DebugMode,
  [switch]$Stop,
  [switch]$NoRestart,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root

function Fail([string]$msg) { Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }
function Info([string]$msg) { Write-Host $msg -ForegroundColor Cyan }
function FullPath([string]$p) { if ([IO.Path]::IsPathRooted($p)) { [IO.Path]::GetFullPath($p) } else { [IO.Path]::GetFullPath((Join-Path $root $p)) } }

# --- Running instance on the port ---
# Who listens on the port? Get-NetTCPConnection and netstat can come back empty in restricted shells, so there is a fallback below.
function Get-PortOwner([int]$p) {
  $ownerId = $null
  $c = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c) { $ownerId = [int]$c.OwningProcess }
  else {
    # Listening sockets have 0.0.0.0:0 (or [::]:0) as the foreign address; the state word depends on the language of Windows
    foreach ($line in @(& netstat.exe -ano -p tcp 2>$null)) {
      if ($line -match ('^\s*TCP\s+\S+:' + $p + '\s+(0\.0\.0\.0|\[::\]):0\s+\S+\s+(\d+)\s*$')) { $ownerId = [int]$Matches[2]; break }
    }
  }
  if (-not $ownerId) { return $null }
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$ownerId" -ErrorAction SilentlyContinue
  [pscustomobject]@{
    Id = $ownerId
    ParentId = if ($proc) { [int]$proc.ParentProcessId } else { 0 }
    Name = if ($proc) { $proc.Name } else { '?' }
    CommandLine = if ($proc -and $proc.CommandLine) { $proc.CommandLine } else { '' }
  }
}
function Test-PortAnswers([int]$p) {
  try { Invoke-WebRequest -Uri "http://127.0.0.1:$p/api/health" -UseBasicParsing -TimeoutSec 2 | Out-Null; $true } catch { $false }
}
# Node processes of this project that run the server (built bundle, or the tsx dev server with its watcher)
function Get-OurServerProcesses {
  Get-CimInstance Win32_Process -Filter "name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $cl = ($_.CommandLine + '').Replace('/', '\')
    $cl.IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $cl -match 'server\.mjs|src\\main\.ts'
  }
}
# An instance counts as "ours" if it is a node process from this project folder.
function Test-OurInstance($owner) {
  $owner.Name -like 'node*' -and $owner.CommandLine -and $owner.CommandLine.Replace('/', '\').IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0
}
# Ends a process with everything it started (a tsx watcher would otherwise start the server again)
function Stop-Tree([int]$id) { & taskkill.exe /PID $id /T /F 2>&1 | Out-Null }
function Wait-PortFree([int]$p) {
  for ($i = 0; $i -lt 40; $i++) { if (-not (Get-PortOwner $p) -and -not (Test-PortAnswers $p)) { return }; Start-Sleep -Milliseconds 250 }
  Fail "Port $p is still in use after 10 seconds."
}
function Stop-PortOwner([int]$p) {
  $owner = Get-PortOwner $p
  if (-not $owner) {
    if (-not (Test-PortAnswers $p)) { return $false }
    # The port answers, but its owner cannot be read: look for a server of this project by its command line
    $ours = @(Get-OurServerProcesses)
    if (-not $ours.Count) { Fail "Port $p answers, but its owner cannot be found and it is no server of this project. Choose another port (-Port 8090)." }
    if ($NoRestart -and -not $Stop) { Fail "The editor already runs on port $p. Without -NoRestart it would be restarted." }
    if ($Stop) { Info "Stopping the editor on port $p ..." } else { Info "The editor already runs on port $p, stopping it for the restart ..." }
    foreach ($o in $ours) { Stop-Tree $o.ProcessId }
    Wait-PortFree $p
    return $true
  }
  if (-not (Test-OurInstance $owner)) {
    $what = "$($owner.Name) (PID $($owner.Id))"
    if (-not $Force) { Fail "Port $p is used by another program: $what. It is not stopped. Choose another port (-Port 8090) or stop it with -Force." }
    Write-Host "Stopping another program on port $($p): $what" -ForegroundColor Yellow
  } elseif ($NoRestart -and -not $Stop) {
    Fail "The editor already runs on port $p (PID $($owner.Id)). Without -NoRestart it would be restarted."
  } else {
    if ($Stop) { Info "Stopping the editor on port $p (PID $($owner.Id)) ..." }
    else { Info "The editor already runs on port $p (PID $($owner.Id)), stopping it for the restart ..." }
  }
  Stop-Tree $owner.Id
  # A dev watcher above the server (tsx watch) would start it again: end it as well
  $parent = if ($owner.ParentId) { Get-CimInstance Win32_Process -Filter "ProcessId=$($owner.ParentId)" -ErrorAction SilentlyContinue } else { $null }
  if ($parent -and ($parent.CommandLine + '') -match 'tsx' -and ($parent.CommandLine + '') -match 'watch') { Stop-Tree $parent.ProcessId }
  Wait-PortFree $p
  return $true
}

if ($Stop) {
  if (Stop-PortOwner $Port) { Info "Stopped. Port $Port is free." } else { Info "Nothing runs on port $Port." }
  exit 0
}
Stop-PortOwner $Port | Out-Null

# --- Requirements ---
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail 'Node.js was not found. Please install Node 22 or newer (https://nodejs.org).' }
$nodeMajor = [int](((& node --version).TrimStart('v')).Split('.')[0])
if ($nodeMajor -lt 22) { Fail "Node $nodeMajor is too old, Node 22 or newer is needed." }

$installed = Join-Path $root 'node_modules\.package-lock.json'
if (-not (Test-Path $installed) -or (Get-Item (Join-Path $root 'package-lock.json')).LastWriteTime -gt (Get-Item $installed -Force).LastWriteTime) {
  Info 'Packages are missing or out of date, running npm install ...'
  & npm.cmd install
  if ($LASTEXITCODE -ne 0) { Fail 'npm install failed.' }
  (Get-Item $installed -Force).LastWriteTime = Get-Date  # npm leaves the file alone if nothing changed
}

# --- Build if necessary ---
$webOut = Join-Path $root 'apps\web\dist\index.html'
$srvOut = Join-Path $root 'apps\server\dist\server.mjs'
$sources = @('apps\web\src', 'apps\web\public', 'apps\web\index.html', 'apps\web\package.json', 'apps\web\vite.config.ts', 'apps\web\tailwind.config.js',
             'apps\server\src', 'apps\server\package.json', 'packages\core\src', 'package.json', 'english.lang', 'german.lang') | ForEach-Object { Join-Path $root $_ } | Where-Object { Test-Path $_ }
$newest = Get-ChildItem -LiteralPath $sources -Recurse -File -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -notmatch '\\(node_modules|dist)\\' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$needBuild = $Rebuild -or -not (Test-Path $webOut) -or -not (Test-Path $srvOut)
if (-not $needBuild -and $newest) {
  $oldestOut = @((Get-Item $webOut).LastWriteTime, (Get-Item $srvOut).LastWriteTime) | Sort-Object | Select-Object -First 1
  if ($newest.LastWriteTime -gt $oldestOut) { $needBuild = $true; Info "The source is newer than the build ($($newest.Name)), building again ..." }
}
if ($needBuild) {
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { Fail 'The build failed.' }
}

# --- Folders and environment ---
if (-not $DataDir) {
  if (Test-Path (Join-Path $root 'data')) { $DataDir = 'data' }
  elseif (Test-Path (Join-Path $root 'dev\data')) { $DataDir = 'dev\data' }
  else { $DataDir = 'data' }
}
$dataPath = FullPath $DataDir
New-Item -ItemType Directory -Force -Path $dataPath | Out-Null

$env:HPE_HOST = $BindAddress
$env:HPE_PORT = "$Port"
$env:HPE_DATA_DIR = $dataPath
$env:HPE_WEB_DIR = (Join-Path $root 'apps\web\dist')
if ($ConfigDir) { $env:HPE_CONFIG_DIR = FullPath $ConfigDir } else { Remove-Item Env:HPE_CONFIG_DIR -ErrorAction SilentlyContinue }
if ($DebugMode) { $env:HPE_DEBUG = '1' } else { Remove-Item Env:HPE_DEBUG -ErrorAction SilentlyContinue }

$url = "http://$(if ($BindAddress -eq '0.0.0.0') { 'localhost' } else { $BindAddress }):$Port/"
Info "Data:    $dataPath"
if ($ConfigDir) { Info "Config:  $($env:HPE_CONFIG_DIR)" }
if ($DebugMode) { Info 'Debug mode is available (Alt+Shift+D switches it on and off in the browser).' }
Info "Address: $url   (stop with Ctrl+C)"
if ($BindAddress -ne '127.0.0.1' -and $BindAddress -ne 'localhost') {
  Write-Host 'Note: the server is reachable from the network, without HTTPS. Only use it in a trusted home network.' -ForegroundColor Yellow
}

# --- Open the browser as soon as the server responds ---
$job = $null
if (-not $NoBrowser) {
  $job = Start-Job -ScriptBlock {
    param($u)
    for ($i = 0; $i -lt 60; $i++) {
      try { Invoke-WebRequest -Uri ($u + 'api/health') -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process $u; return } catch { Start-Sleep -Milliseconds 500 }
    }
  } -ArgumentList $url
}

# --- Server in the foreground ---
try {
  & node (Join-Path $root 'apps\server\dist\server.mjs')
  if ($LASTEXITCODE -ne 0) { Fail "The server ended with error code $LASTEXITCODE." }
} finally {
  if ($job) { Stop-Job $job -ErrorAction SilentlyContinue; Remove-Job $job -Force -ErrorAction SilentlyContinue }
}
