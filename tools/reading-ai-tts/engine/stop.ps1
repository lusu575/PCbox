$ErrorActionPreference = "Stop"
$Root = [System.IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$StateFile = Join-Path $Root "runtime\server-state.json"
$PidFile = Join-Path $Root "runtime\server.pid"

if (!(Test-Path -LiteralPath $StateFile -PathType Leaf)) {
  Write-Host "PCbox AI reading service is not running."
  exit 0
}
$state = Get-Content -LiteralPath $StateFile -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
$serverPid = [int]$state.pid
if ($serverPid -le 0 -or [string]::IsNullOrWhiteSpace([string]$state.root)) {
  throw "The PCbox AI reading ownership state is invalid; no process was stopped."
}
$stateRoot = [System.IO.Path]::GetFullPath([string]$state.root)
if (![string]::Equals($stateRoot.TrimEnd('\'), $Root.TrimEnd('\'), [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "The service belongs to another installation; no process was stopped."
}
$process = Get-Process -Id $serverPid -ErrorAction SilentlyContinue
if ($process) { Stop-Process -Id $serverPid -Force -ErrorAction Stop }
Remove-Item -LiteralPath $StateFile,$PidFile -Force -ErrorAction SilentlyContinue
Write-Host "PCbox AI reading service stopped."
