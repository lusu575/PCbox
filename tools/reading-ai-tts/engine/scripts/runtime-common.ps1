$ErrorActionPreference = "Stop"

function Resolve-ReadingTtsFinalPath {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path
  )

  $candidate = [System.IO.Path]::GetFullPath($Path)
  if (!(Test-Path -LiteralPath $candidate)) {
    throw "Cannot resolve a process identity path that does not exist: $candidate"
  }

  $seen = New-Object 'System.Collections.Generic.HashSet[string]' (
    [System.StringComparer]::OrdinalIgnoreCase
  )
  for ($hop = 0; $hop -lt 16; $hop++) {
    if (!$seen.Add($candidate)) {
      throw "A cycle was detected while resolving process identity: $candidate"
    }

    $probe = $candidate
    $suffix = ""
    $replaced = $false
    while (![string]::IsNullOrWhiteSpace($probe)) {
      $item = Get-Item -LiteralPath $probe -Force -ErrorAction Stop
      $linkType = [string]$item.LinkType
      if ($linkType -in @("Junction", "SymbolicLink")) {
        $targets = @($item.Target)
        if ($targets.Count -ne 1 -or [string]::IsNullOrWhiteSpace([string]$targets[0])) {
          throw "The process identity link has an ambiguous target: $probe"
        }
        $target = [string]$targets[0]
        if (![System.IO.Path]::IsPathRooted($target)) {
          $target = Join-Path (Split-Path -Parent $probe) $target
        }
        $candidate = if ([string]::IsNullOrWhiteSpace($suffix)) {
          [System.IO.Path]::GetFullPath($target)
        } else {
          [System.IO.Path]::GetFullPath((Join-Path $target $suffix))
        }
        if (!(Test-Path -LiteralPath $candidate)) {
          throw "The process identity link target does not exist: $candidate"
        }
        $replaced = $true
        break
      }

      $parent = Split-Path -Parent $probe
      if ([string]::IsNullOrWhiteSpace($parent) -or $parent -eq $probe) {
        break
      }
      $leaf = Split-Path -Leaf $probe
      $suffix = if ([string]::IsNullOrWhiteSpace($suffix)) {
        $leaf
      } else {
        Join-Path $leaf $suffix
      }
      $probe = $parent
    }

    if (!$replaced) {
      return $candidate
    }
  }

  throw "Too many links were encountered while resolving process identity: $Path"
}

function Set-ReadingTtsPrivateAcl {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path
  )

  if (!(Test-Path -LiteralPath $Path)) {
    throw "Cannot secure a path that does not exist: $Path"
  }

  $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
  $system = New-Object System.Security.Principal.SecurityIdentifier("S-1-5-18")
  $allow = [System.Security.AccessControl.AccessControlType]::Allow
  $rights = [System.Security.AccessControl.FileSystemRights]::FullControl

  # Keep the existing owner and SACL. Replacing the whole security descriptor or
  # calling SetOwner requires privileges that an ordinary desktop user does not have.
  $acl = Get-Acl -LiteralPath $Path
  $isContainer = (Get-Item -LiteralPath $Path).PSIsContainer
  $allowedSidValues = @($currentUser.Value, $system.Value)
  $observedSidValues = New-Object System.Collections.Generic.HashSet[string]
  $alreadyPrivate = [bool]($acl.AreAccessRulesProtected -and $acl.Access.Count -eq 2)
  if ($alreadyPrivate) {
    foreach ($existingRule in $acl.Access) {
      try {
        $existingSid = $existingRule.IdentityReference.Translate(
          [System.Security.Principal.SecurityIdentifier]
        ).Value
      } catch {
        $existingSid = $existingRule.IdentityReference.Value
      }
      $ruleIsPrivate = [bool](
        $allowedSidValues -contains $existingSid -and
        $existingRule.AccessControlType -eq $allow -and
        ($existingRule.FileSystemRights -band $rights) -eq $rights
      )
      if ($isContainer) {
        $requiredInheritance = [System.Security.AccessControl.InheritanceFlags](
          [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor
          [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
        )
        $ruleIsPrivate = [bool](
          $ruleIsPrivate -and
          ($existingRule.InheritanceFlags -band $requiredInheritance) -eq $requiredInheritance
        )
      } else {
        $ruleIsPrivate = [bool](
          $ruleIsPrivate -and
          $existingRule.InheritanceFlags -eq [System.Security.AccessControl.InheritanceFlags]::None
        )
      }
      if (!$ruleIsPrivate) {
        $alreadyPrivate = $false
        break
      }
      [void]$observedSidValues.Add($existingSid)
    }
    $alreadyPrivate = [bool](
      $alreadyPrivate -and
      $observedSidValues.Contains($currentUser.Value) -and
      $observedSidValues.Contains($system.Value)
    )
  }
  if ($alreadyPrivate) {
    return
  }

  $acl.SetAccessRuleProtection($true, $false)
  $existingIdentities = @($acl.Access | ForEach-Object { $_.IdentityReference })
  foreach ($identity in $existingIdentities) {
    $acl.PurgeAccessRules($identity)
  }

  if ($isContainer) {
    $inheritance = [System.Security.AccessControl.InheritanceFlags](
      [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor
      [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    )
    $propagation = [System.Security.AccessControl.PropagationFlags]::None
    foreach ($identity in @($currentUser, $system)) {
      $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
        $identity,
        $rights,
        $inheritance,
        $propagation,
        $allow
      )
      [void]$acl.AddAccessRule($rule)
    }
  } else {
    foreach ($identity in @($currentUser, $system)) {
      $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, $rights, $allow)
      [void]$acl.AddAccessRule($rule)
    }
  }

  Set-Acl -LiteralPath $Path -AclObject $acl
}

function Write-ReadingTtsPrivateTextFile {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,

    [Parameter(Mandatory = $true)]
    [AllowEmptyString()]
    [string]$Value,

    [ValidateSet("ASCII", "UTF8")]
    [string]$Encoding = "ASCII"
  )

  $parent = Split-Path -Parent $Path
  New-Item -ItemType Directory -Force -Path $parent | Out-Null
  Set-ReadingTtsPrivateAcl -Path $parent

  $temporary = "$Path.$([Guid]::NewGuid().ToString('N')).tmp"
  $backup = "$Path.$([Guid]::NewGuid().ToString('N')).backup"
  try {
    $textEncoding = if ($Encoding -eq "UTF8") {
      New-Object System.Text.UTF8Encoding($false)
    } else {
      [System.Text.Encoding]::ASCII
    }
    [System.IO.File]::WriteAllText($temporary, $Value + [Environment]::NewLine, $textEncoding)
    Set-ReadingTtsPrivateAcl -Path $temporary
    if (Test-Path -LiteralPath $Path) {
      [System.IO.File]::Replace($temporary, $Path, $backup, $true)
      Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue
    } else {
      [System.IO.File]::Move($temporary, $Path)
    }
    Set-ReadingTtsPrivateAcl -Path $Path
  } finally {
    Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue
  }
}

function Initialize-ReadingTtsAccessToken {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Root
  )

  $runtime = Join-Path $Root "runtime"
  $tokenFile = Join-Path $runtime "remote-token.txt"
  New-Item -ItemType Directory -Force -Path $runtime | Out-Null
  Set-ReadingTtsPrivateAcl -Path $runtime

  $accessToken = ""
  if (Test-Path -LiteralPath $tokenFile) {
    $accessToken = (Get-Content -LiteralPath $tokenFile -Raw -ErrorAction Stop).Trim()
  }

  if ([string]::IsNullOrWhiteSpace($accessToken)) {
    $bytes = New-Object byte[] 32
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
      $random.GetBytes($bytes)
    } finally {
      $random.Dispose()
    }
    $accessToken = [Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
    Write-ReadingTtsPrivateTextFile -Path $tokenFile -Value $accessToken
  } else {
    Set-ReadingTtsPrivateAcl -Path $tokenFile
  }

  return $accessToken
}

function New-ReadingTtsAuthorizationHeaders {
  param(
    [Parameter(Mandatory = $true)]
    [string]$AccessToken
  )

  if ([string]::IsNullOrWhiteSpace($AccessToken)) {
    throw "The Reading TTS access token is empty."
  }

  return @{ Authorization = "Bearer $AccessToken" }
}

function Get-ReadingTtsLegadoLinkToken {
  param(
    [Parameter(Mandatory = $true)]
    [string]$AccessToken
  )

  if ([string]::IsNullOrWhiteSpace($AccessToken)) {
    throw "The Reading TTS access token is empty."
  }
  $hmac = New-Object System.Security.Cryptography.HMACSHA256(
    ,[System.Text.Encoding]::UTF8.GetBytes($AccessToken.Trim())
  )
  try {
    $digest = $hmac.ComputeHash(
      [System.Text.Encoding]::UTF8.GetBytes("pcbox-legado-link-v1")
    )
  } finally {
    $hmac.Dispose()
  }
  return [Convert]::ToBase64String($digest).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

function Get-ReadingTtsLegadoUrl {
  param(
    [Parameter(Mandatory = $true)]
    [string]$BaseUrl,

    [Parameter(Mandatory = $true)]
    [string]$AccessToken
  )

  $linkToken = Get-ReadingTtsLegadoLinkToken -AccessToken $AccessToken
  return "$($BaseUrl.TrimEnd('/'))/legado/tts?stream=1&key=$linkToken&text={{java.encodeURI(speakText)}}"
}

function Test-ReadingTtsHealth {
  param(
    [Parameter(Mandatory = $true)]
    [string]$AccessToken,

    [string]$Uri = "http://127.0.0.1:7865/health",

    [int]$TimeoutSec = 3,

    [bool]$RequireTokenEnabled = $true,

    [bool]$RequireReady = $false,

    [switch]$NoProxy
  )

  try {
    $headers = New-ReadingTtsAuthorizationHeaders -AccessToken $AccessToken
    if ($Uri.StartsWith("https://", [System.StringComparison]::OrdinalIgnoreCase) -and (Get-Command curl.exe -ErrorAction SilentlyContinue)) {
      $curlArgs = @("-fsS", "--max-time", $TimeoutSec)
      if ($NoProxy) { $curlArgs += @("--noproxy", "*") }
      $curlArgs += @("-H", "Authorization: Bearer $AccessToken", $Uri)
      $body = & curl.exe @curlArgs
      if ($LASTEXITCODE -ne 0) { return $false }
      $health = ($body -join [Environment]::NewLine) | ConvertFrom-Json -ErrorAction Stop
      return [bool](
        $health.ok -and
        (!$RequireTokenEnabled -or $health.tokenEnabled) -and
        (!$RequireReady -or $health.ready)
      )
    }
    $health = Invoke-RestMethod -Uri $Uri -Headers $headers -TimeoutSec $TimeoutSec
    return [bool](
      $health.ok -and
      (!$RequireTokenEnabled -or $health.tokenEnabled) -and
      (!$RequireReady -or $health.ready)
    )
  } catch {
    return $false
  }
}

function Test-ReadingTtsAudio {
  param(
    [Parameter(Mandatory = $true)]
    [string]$AccessToken,

    [Parameter(Mandatory = $true)]
    [string]$BaseUrl,

    [int]$TimeoutSec = 240,

    [switch]$NoProxy
  )

  if (!(Get-Command curl.exe -ErrorAction SilentlyContinue)) { return $false }
  $temporary = Join-Path ([System.IO.Path]::GetTempPath()) "pcbox-remote-audio-$([Guid]::NewGuid().ToString('N')).wav"
  try {
    $uri = "$($BaseUrl.TrimEnd('/'))/legado/tts"
    $curlArgs = @("-fsS", "--max-time", $TimeoutSec)
    if ($NoProxy) { $curlArgs += @("--noproxy", "*") }
    $linkToken = Get-ReadingTtsLegadoLinkToken -AccessToken $AccessToken
    $curlArgs += @(
      "-G",
      "--data-urlencode", "key=$linkToken",
      "--data-urlencode", "text=PCbox remote audio connectivity test.",
      "--data", "stream=0",
      "-o", $temporary,
      $uri
    )
    & curl.exe @curlArgs
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $temporary -PathType Leaf)) {
      return $false
    }
    $bytes = [System.IO.File]::ReadAllBytes($temporary)
    return [bool](
      $bytes.Length -gt 44 -and
      [System.Text.Encoding]::ASCII.GetString($bytes, 0, 4) -eq "RIFF"
    )
  } catch {
    return $false
  } finally {
    Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue
  }
}

function Protect-ReadingTtsSecret {
  param(
    [Parameter(Mandatory = $true)]
    [string]$PlainText
  )

  $plainBytes = [System.Text.Encoding]::UTF8.GetBytes($PlainText)
  $entropy = [System.Text.Encoding]::UTF8.GetBytes("ReadingAiTts.FixedTunnel.v1")
  $protectedBytes = [System.Security.Cryptography.ProtectedData]::Protect(
    $plainBytes,
    $entropy,
    [System.Security.Cryptography.DataProtectionScope]::CurrentUser
  )
  return "dpapi:$([Convert]::ToBase64String($protectedBytes))"
}

function Read-ReadingTtsProtectedSecret {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path
  )

  if (!(Test-Path -LiteralPath $Path)) {
    throw "Secret file is missing: $Path"
  }

  $stored = (Get-Content -LiteralPath $Path -Raw -ErrorAction Stop).Trim()
  if ([string]::IsNullOrWhiteSpace($stored)) {
    throw "Secret file is empty: $Path"
  }

  if ($stored.StartsWith("dpapi:", [System.StringComparison]::OrdinalIgnoreCase)) {
    $protectedBytes = [Convert]::FromBase64String($stored.Substring(6))
    $entropy = [System.Text.Encoding]::UTF8.GetBytes("ReadingAiTts.FixedTunnel.v1")
    $plainBytes = [System.Security.Cryptography.ProtectedData]::Unprotect(
      $protectedBytes,
      $entropy,
      [System.Security.Cryptography.DataProtectionScope]::CurrentUser
    )
    Set-ReadingTtsPrivateAcl -Path $Path
    return [System.Text.Encoding]::UTF8.GetString($plainBytes)
  }

  # One-time migration of an existing plaintext tunnel token for the current user.
  $protected = Protect-ReadingTtsSecret -PlainText $stored
  Write-ReadingTtsPrivateTextFile -Path $Path -Value $protected
  return $stored
}
