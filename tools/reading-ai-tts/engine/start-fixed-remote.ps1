$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Runtime = Join-Path $Root "runtime"
$TunnelTokenFile = Join-Path $Runtime "fixed-tunnel-token.txt"
$HostnameFile = Join-Path $Runtime "fixed-tunnel-hostname.txt"
$RemoteInfoFile = Join-Path $Runtime "remote-url.txt"
$RemoteStateFile = Join-Path $Runtime "remote-state.json"
$PidFile = Join-Path $Runtime "cloudflared.pid"
$TunnelStateFile = Join-Path $Runtime "cloudflared-state.json"
$Cloudflared = Join-Path $Root "tools\cloudflared.exe"
$CloudflaredOutLog = Join-Path $Runtime "cloudflared.out.log"
$CloudflaredErrLog = Join-Path $Runtime "cloudflared.err.log"
. (Join-Path $Root "scripts\runtime-common.ps1")

$accessToken = Initialize-ReadingTtsAccessToken -Root $Root
& (Join-Path $Root "scripts\install-cloudflared.ps1")

foreach ($required in @($TunnelTokenFile, $HostnameFile)) {
  if (!(Test-Path -LiteralPath $required -PathType Leaf)) {
    throw "Fixed tunnel is not configured. Missing: $required"
  }
}

$tunnelToken = Read-ReadingTtsProtectedSecret -Path $TunnelTokenFile
$hostname = (Get-Content -LiteralPath $HostnameFile -Raw).Trim().ToLowerInvariant()
$hostname = $hostname -replace '^https?://', ''
$hostname = $hostname.Split('/')[0]
if ($hostname -notmatch '^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$') {
  throw "The fixed tunnel hostname is invalid."
}
if ([string]::IsNullOrWhiteSpace($tunnelToken)) {
  throw "The Cloudflare tunnel token is empty."
}
Set-ReadingTtsPrivateAcl -Path $HostnameFile

# Health probes always use the Authorization header supplied by the shared helper.
$localHealthy = Test-ReadingTtsHealth -AccessToken $accessToken -TimeoutSec 3 -RequireReady $true
& (Join-Path $Root "stop-remote.ps1") -Quiet

if (!$localHealthy) {
  & (Join-Path $Root "stop.ps1")
  Start-Process -FilePath "powershell.exe" `
    -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $Root "start.ps1")) `
    -WindowStyle Hidden `
    -WorkingDirectory $Root | Out-Null
}

$healthy = $false
for ($i = 0; $i -lt 180; $i++) {
  Start-Sleep -Seconds 1
  if (Test-ReadingTtsHealth -AccessToken $accessToken -TimeoutSec 3 -RequireReady $true) {
    $healthy = $true
    break
  }
}
if (!$healthy) {
  throw "Local TTS service did not start."
}

foreach ($logFile in @($CloudflaredOutLog, $CloudflaredErrLog)) {
  Remove-Item -LiteralPath $logFile -Force -ErrorAction SilentlyContinue
}

$env:TUNNEL_TOKEN = $tunnelToken
$tunnelInstanceId = [Guid]::NewGuid().ToString("D")
try {
  $tunnelProcess = Start-Process -FilePath $Cloudflared `
    -ArgumentList @("tunnel", "--no-autoupdate", "run") `
    -WindowStyle Hidden `
    -RedirectStandardOutput $CloudflaredOutLog `
    -RedirectStandardError $CloudflaredErrLog `
    -WorkingDirectory $Root `
    -PassThru
} finally {
  Remove-Item Env:\TUNNEL_TOKEN -ErrorAction SilentlyContinue
  $tunnelToken = $null
}
try {
  $tunnelProcess.Refresh()
  $ownership = [ordered]@{
    pid = $tunnelProcess.Id
    startTime = $tunnelProcess.StartTime.ToUniversalTime().ToString("o")
    root = [System.IO.Path]::GetFullPath($Root)
    instanceId = $tunnelInstanceId
    executable = [System.IO.Path]::GetFullPath($Cloudflared)
  }
  Write-ReadingTtsPrivateTextFile -Path $TunnelStateFile -Value ($ownership | ConvertTo-Json -Compress) -Encoding UTF8
  Write-ReadingTtsPrivateTextFile -Path $PidFile -Value ([string]$tunnelProcess.Id)
} catch {
  Stop-Process -Id $tunnelProcess.Id -Force -ErrorAction SilentlyContinue
  throw
}

$remoteBase = "https://$hostname"
$healthUrl = "$remoteBase/health"
$connected = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  if ($tunnelProcess.HasExited) {
    break
  }
  if (Test-ReadingTtsHealth -AccessToken $accessToken -Uri $healthUrl -TimeoutSec 5) {
    $connected = $true
    break
  }
}
if (!$connected) {
  & (Join-Path $Root "stop-remote.ps1") -Quiet
  throw "Fixed tunnel failed. Check the hostname, tunnel token, and Cloudflare public hostname route."
}

$directConnected = Test-ReadingTtsHealth `
  -AccessToken $accessToken `
  -Uri $healthUrl `
  -TimeoutSec 10 `
  -RequireReady $true `
  -NoProxy
if (!$directConnected) {
  & (Join-Path $Root "stop-remote.ps1") -Quiet
  throw "The fixed hostname is not reachable without the PC proxy. Check its public DNS record."
}

$audioVerified = Test-ReadingTtsAudio `
  -AccessToken $accessToken `
  -BaseUrl $remoteBase `
  -TimeoutSec 240 `
  -NoProxy
if (!$audioVerified) {
  & (Join-Path $Root "stop-remote.ps1") -Quiet
  throw "The public tunnel health check passed, but a real WAV request failed."
}

$legadoUrl = Get-ReadingTtsLegadoUrl -BaseUrl $remoteBase -AccessToken $accessToken
$state = [ordered]@{
  mode = "fixed"
  baseUrl = $remoteBase
  legadoUrl = $legadoUrl
  healthUrl = $healthUrl
  pid = $tunnelProcess.Id
  startedAt = (Get-Date).ToString("o")
  verified = $true
  directVerified = $true
  audioVerified = $true
  verifiedAt = (Get-Date).ToUniversalTime().ToString("o")
}
Write-ReadingTtsPrivateTextFile -Path $RemoteStateFile -Value ($state | ConvertTo-Json -Compress) -Encoding UTF8

$info = @"
Reading AI TTS - Fixed Tunnel

URL:
$legadoUrl

Content-Type:
audio/wav

Paste this single URL into Legado's url field. No request header is required.
This URL stays the same after PC or tunnel restarts.
"@
Write-ReadingTtsPrivateTextFile -Path $RemoteInfoFile -Value $info -Encoding UTF8
Write-ReadingTtsPrivateTextFile -Path (Join-Path $Runtime "connection-mode.txt") -Value "fixed"
Write-Host $info
