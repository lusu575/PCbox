$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Runtime = Join-Path $Root "runtime"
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

$tunnelInstanceId = [Guid]::NewGuid().ToString("D")
$tunnelProcess = Start-Process -FilePath $Cloudflared `
  -ArgumentList @("tunnel", "--url", "http://127.0.0.1:7865", "--no-autoupdate") `
  -WindowStyle Hidden `
  -RedirectStandardOutput $CloudflaredOutLog `
  -RedirectStandardError $CloudflaredErrLog `
  -WorkingDirectory $Root `
  -PassThru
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

$remoteBase = $null
for ($i = 0; $i -lt 45; $i++) {
  Start-Sleep -Seconds 1
  if ($tunnelProcess.HasExited) {
    break
  }

  $log = ""
  foreach ($logFile in @($CloudflaredOutLog, $CloudflaredErrLog)) {
    if (Test-Path -LiteralPath $logFile) {
      $log += Get-Content -LiteralPath $logFile -Raw -ErrorAction SilentlyContinue
    }
  }
  $match = [regex]::Match($log, "https://[a-zA-Z0-9-]+\.trycloudflare\.com")
  if ($match.Success) {
    $remoteBase = $match.Value
    break
  }
}
if (!$remoteBase) {
  & (Join-Path $Root "stop-remote.ps1") -Quiet
  throw "Quick tunnel failed. See $CloudflaredErrLog"
}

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
  throw "Quick tunnel started but the authenticated public health check failed."
}

# A proxy can resolve a brand-new trycloudflare hostname before the phone's normal
# DNS path can. Do not publish the URL until a proxy-free request succeeds.
$directConnected = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  if ($tunnelProcess.HasExited) { break }
  if (Test-ReadingTtsHealth `
      -AccessToken $accessToken `
      -Uri $healthUrl `
      -TimeoutSec 5 `
      -RequireReady $true `
      -NoProxy) {
    $directConnected = $true
    break
  }
}
if (!$directConnected) {
  & (Join-Path $Root "stop-remote.ps1") -Quiet
  throw "The temporary hostname did not become reachable without the PC proxy. Wait a minute and try again."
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
  mode = "temporary"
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
Reading AI TTS - Quick Tunnel

URL:
$legadoUrl

Content-Type:
audio/wav

Paste this single URL into Legado's url field. No request header is required.
This temporary URL changes after the tunnel restarts.
"@
Write-ReadingTtsPrivateTextFile -Path $RemoteInfoFile -Value $info -Encoding UTF8
Write-ReadingTtsPrivateTextFile -Path (Join-Path $Runtime "connection-mode.txt") -Value "temporary"
Write-Host $info
