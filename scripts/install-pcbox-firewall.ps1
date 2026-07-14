param([Parameter(Mandatory=$true)][string]$Executable)
$ErrorActionPreference = "Stop"
$tcpRuleName = "PCbox LAN Transfer"
$udpRuleName = "PCbox LAN Discovery"
$resolved = [System.IO.Path]::GetFullPath($Executable)
if (!(Test-Path -LiteralPath $resolved -PathType Leaf) -or [System.IO.Path]::GetFileName($resolved) -ne "PCbox.exe") {
  throw "PCbox.exe path is invalid."
}
Get-NetFirewallRule -DisplayName $tcpRuleName,$udpRuleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $tcpRuleName -Direction Inbound -Action Allow -Profile Private -Protocol TCP -LocalPort 47632 -RemoteAddress LocalSubnet -Program $resolved | Out-Null
New-NetFirewallRule -DisplayName $udpRuleName -Direction Inbound -Action Allow -Profile Private -Protocol UDP -LocalPort 47631 -RemoteAddress LocalSubnet -Program $resolved | Out-Null
