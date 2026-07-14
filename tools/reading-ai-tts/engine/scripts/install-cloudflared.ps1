$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Tools = Join-Path $Root "tools"
$Cloudflared = Join-Path $Tools "cloudflared.exe"
$Temporary = Join-Path $Tools "cloudflared.exe.tmp"
$Backup = Join-Path $Tools "cloudflared.exe.backup"
$Version = "2026.6.1"
$ExpectedSha256 = "5253E66F1F493C4E13539749F1AA86FD0C61E3072900FEC29A44BA046A6D97E2"
$Url = "https://github.com/cloudflare/cloudflared/releases/download/$Version/cloudflared-windows-amd64.exe"

New-Item -ItemType Directory -Force -Path $Tools | Out-Null

function Test-CloudflaredHash {
  param([Parameter(Mandatory = $true)][string]$Path)

  if (!(Test-Path -LiteralPath $Path -PathType Leaf)) {
    return $false
  }
  $actual = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
  return [string]::Equals($actual, $ExpectedSha256, [System.StringComparison]::OrdinalIgnoreCase)
}

if (Test-CloudflaredHash -Path $Cloudflared) {
  Write-Host "cloudflared $Version is installed and verified."
  exit 0
}

Remove-Item -LiteralPath $Temporary -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $Backup -Force -ErrorAction SilentlyContinue

try {
  Write-Host "Downloading verified cloudflared $Version..."
  Invoke-WebRequest -Uri $Url -OutFile $Temporary -UseBasicParsing
  if (!(Test-CloudflaredHash -Path $Temporary)) {
    throw "The downloaded cloudflared SHA256 does not match the pinned official release."
  }

  if (Test-Path -LiteralPath $Cloudflared) {
    [System.IO.File]::Replace($Temporary, $Cloudflared, $Backup, $true)
    Remove-Item -LiteralPath $Backup -Force -ErrorAction SilentlyContinue
  } else {
    [System.IO.File]::Move($Temporary, $Cloudflared)
  }

  if (!(Test-CloudflaredHash -Path $Cloudflared)) {
    throw "The installed cloudflared failed post-install verification."
  }
} finally {
  Remove-Item -LiteralPath $Temporary -Force -ErrorAction SilentlyContinue
}

Write-Host "Installed and verified: $Cloudflared"
