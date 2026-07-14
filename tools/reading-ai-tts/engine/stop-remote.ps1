param(
  [switch]$Quiet,
  [switch]$MigrateLegacyOnly
)

$ErrorActionPreference = "Stop"
$Root = [System.IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$Runtime = Join-Path $Root "runtime"
$PidFile = Join-Path $Runtime "cloudflared.pid"
$TunnelStateFile = Join-Path $Runtime "cloudflared-state.json"
$RemoteStateFile = Join-Path $Runtime "remote-state.json"
$ExpectedExecutable = [System.IO.Path]::GetFullPath((Join-Path $Root "tools\cloudflared.exe"))
. (Join-Path $Root "scripts\runtime-common.ps1")

function Remove-ReadingTtsTunnelState {
  Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $TunnelStateFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $Runtime "remote-state.json") -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $Runtime "remote-url.txt") -Force -ErrorAction SilentlyContinue
}

function Try-MigrateReadingTtsLegacyTunnelState {
  $migrationStage = "preflight"
  if (
    !(Test-Path -LiteralPath $PidFile -PathType Leaf) -or
    !(Test-Path -LiteralPath $RemoteStateFile -PathType Leaf)
  ) {
    return $false
  }

  try {
    $migrationStage = "read legacy PID"
    $legacyPid = 0
    $pidText = (Get-Content -LiteralPath $PidFile -Raw -ErrorAction Stop).Trim()
    if (![int]::TryParse($pidText, [ref]$legacyPid) -or $legacyPid -le 0) {
      return $false
    }

    $migrationStage = "read legacy remote state"
    $legacyRemoteState = Get-Content -LiteralPath $RemoteStateFile -Raw -ErrorAction Stop |
      ConvertFrom-Json -ErrorAction Stop
    $remotePid = 0
    if (
      ![int]::TryParse([string]$legacyRemoteState.pid, [ref]$remotePid) -or
      $remotePid -ne $legacyPid
    ) {
      return $false
    }

    $migrationStage = "verify process identity"
    $legacyProcess = Get-Process -Id $legacyPid -ErrorAction SilentlyContinue
    if (!$legacyProcess -or !$legacyProcess.Path) {
      return $false
    }
    $actualExecutable = [System.IO.Path]::GetFullPath($legacyProcess.Path)
    if (![string]::Equals($actualExecutable, $ExpectedExecutable, [System.StringComparison]::OrdinalIgnoreCase)) {
      return $false
    }

    $migrationStage = "capture process identity"
    $legacyProcess.Refresh()
    $ownership = [ordered]@{
      pid = $legacyPid
      startTime = $legacyProcess.StartTime.ToUniversalTime().ToString("o")
      root = $Root
      instanceId = [Guid]::NewGuid().ToString("D")
      executable = $ExpectedExecutable
    }
    $migrationStage = "sanitize legacy remote state"
    # Remove any legacy query credential while retaining the user's working tunnel URLs.
    $baseUrl = ([string]$legacyRemoteState.baseUrl).TrimEnd('/')
    if ($baseUrl) {
      $legadoUrl = [string]$legacyRemoteState.legadoUrl
      $queryCredentialPattern = '[?&]' + 'token='
      if ([string]::IsNullOrWhiteSpace($legadoUrl) -or $legadoUrl -match $queryCredentialPattern) {
        $legadoUrl = "$baseUrl/legado/tts?stream=1&text={{java.encodeURI(speakText)}}"
      }
      $safeRemoteState = [ordered]@{
        mode = [string]$legacyRemoteState.mode
        baseUrl = $baseUrl
        legadoUrl = $legadoUrl
        healthUrl = "$baseUrl/health"
        pid = $legacyPid
        startedAt = [string]$legacyRemoteState.startedAt
        verified = [bool]$legacyRemoteState.verified
        verifiedAt = [string]$legacyRemoteState.verifiedAt
      }
      Write-ReadingTtsPrivateTextFile `
        -Path $RemoteStateFile `
        -Value ($safeRemoteState | ConvertTo-Json -Compress) `
        -Encoding UTF8
    }
    $migrationStage = "secure legacy PID"
    Write-ReadingTtsPrivateTextFile -Path $PidFile -Value ([string]$legacyPid)
    # The structured ownership file is the final atomic commit marker for migration.
    $migrationStage = "commit structured ownership"
    Write-ReadingTtsPrivateTextFile `
      -Path $TunnelStateFile `
      -Value ($ownership | ConvertTo-Json -Compress) `
      -Encoding UTF8
    return $true
  } catch {
    Write-Warning "Legacy tunnel migration failed during: $migrationStage."
    return $false
  }
}

if (!(Test-Path -LiteralPath $TunnelStateFile -PathType Leaf)) {
  $migrated = Try-MigrateReadingTtsLegacyTunnelState
  if ($migrated) {
    if (!$Quiet) {
      Write-Host "Legacy tunnel ownership was secured without stopping the active tunnel. Run stop again when you want to stop it."
    }
    exit 0
  }

  if ($MigrateLegacyOnly) {
    throw "Legacy tunnel ownership could not be verified; no process was stopped."
  }

  if (Test-Path -LiteralPath $PidFile -PathType Leaf) {
    $legacyPid = 0
    [void][int]::TryParse((Get-Content -LiteralPath $PidFile -Raw).Trim(), [ref]$legacyPid)
    if ($legacyPid -gt 0 -and (Get-Process -Id $legacyPid -ErrorAction SilentlyContinue)) {
      throw "A legacy tunnel PID exists without ownership state; no process was stopped. Restart Windows or stop that verified process manually once."
    }
  }
  Remove-ReadingTtsTunnelState
  if (!$Quiet) {
    Write-Host "Remote tunnel is not running."
  }
  exit 0
}

if ($MigrateLegacyOnly) {
  if (!$Quiet) {
    Write-Host "Structured tunnel ownership already exists; no process was stopped."
  }
  exit 0
}

try {
  $state = Get-Content -LiteralPath $TunnelStateFile -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
} catch {
  throw "The tunnel ownership state is invalid; no process was stopped."
}

$tunnelPid = 0
$instanceGuid = [Guid]::Empty
$stateStartTime = [DateTimeOffset]::MinValue
if (
  ![int]::TryParse([string]$state.pid, [ref]$tunnelPid) -or
  $tunnelPid -le 0 -or
  ![Guid]::TryParse([string]$state.instanceId, [ref]$instanceGuid) -or
  $instanceGuid -eq [Guid]::Empty -or
  ![DateTimeOffset]::TryParse([string]$state.startTime, [ref]$stateStartTime) -or
  [string]::IsNullOrWhiteSpace([string]$state.root) -or
  [string]::IsNullOrWhiteSpace([string]$state.executable)
) {
  throw "The tunnel ownership state is incomplete; no process was stopped."
}

try {
  $stateRoot = [System.IO.Path]::GetFullPath([string]$state.root)
  $stateExecutable = [System.IO.Path]::GetFullPath([string]$state.executable)
} catch {
  throw "The tunnel ownership paths are invalid; no process was stopped."
}

if (
  ![string]::Equals($stateRoot.TrimEnd('\'), $Root.TrimEnd('\'), [System.StringComparison]::OrdinalIgnoreCase) -or
  ![string]::Equals($stateExecutable, $ExpectedExecutable, [System.StringComparison]::OrdinalIgnoreCase)
) {
  throw "The tunnel ownership state belongs to another installation; no process was stopped."
}

$process = Get-Process -Id $tunnelPid -ErrorAction SilentlyContinue
if (!$process) {
  Remove-ReadingTtsTunnelState
  if (!$Quiet) {
    Write-Host "Remote tunnel was not running; stale state was removed."
  }
  exit 0
}

try {
  $actualExecutable = [System.IO.Path]::GetFullPath($process.Path)
  $actualStartTime = $process.StartTime.ToUniversalTime()
} catch {
  throw "The recorded tunnel process identity cannot be verified; no process was stopped."
}

$startDelta = [Math]::Abs(($actualStartTime - $stateStartTime.UtcDateTime).TotalSeconds)
if (
  ![string]::Equals($actualExecutable, $ExpectedExecutable, [System.StringComparison]::OrdinalIgnoreCase) -or
  $startDelta -gt 2
) {
  throw "The recorded tunnel PID has been reused; no process was stopped."
}

Stop-Process -Id $tunnelPid -Force -ErrorAction Stop
Remove-ReadingTtsTunnelState
if (!$Quiet) {
  Write-Host "Remote tunnel stopped."
}
