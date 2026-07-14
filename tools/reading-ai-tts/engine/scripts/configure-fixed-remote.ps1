param([Parameter(Mandatory=$true)][string]$Hostname)
$ErrorActionPreference = "Stop"
$Root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
. (Join-Path $Root "scripts\runtime-common.ps1")
$hostnameValue = $Hostname.Trim().ToLowerInvariant() -replace '^https?://',''
$hostnameValue = $hostnameValue.Split('/')[0]
if ($hostnameValue -notmatch '^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$') { throw "Invalid fixed tunnel hostname." }
$token = [string]$env:PCBOX_TUNNEL_TOKEN
if ([string]::IsNullOrWhiteSpace($token)) { throw "Cloudflare tunnel token is required." }
$runtime = Join-Path $Root "runtime"
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
Write-ReadingTtsPrivateTextFile -Path (Join-Path $runtime "fixed-tunnel-hostname.txt") -Value $hostnameValue
Write-ReadingTtsPrivateTextFile -Path (Join-Path $runtime "fixed-tunnel-token.txt") -Value (Protect-ReadingTtsSecret -PlainText $token)
