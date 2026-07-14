param(
  [Parameter(Mandatory = $true)][string]$TemplateRoot,
  [Parameter(Mandatory = $true)][string]$LegacyRoot,
  [Parameter(Mandatory = $true)][string]$TargetRoot,
  [string]$EnvironmentRoot = "F:\DevEnvironments\Python"
)
$ErrorActionPreference = "Stop"
$TemplateRoot = [System.IO.Path]::GetFullPath($TemplateRoot)
$LegacyRoot = [System.IO.Path]::GetFullPath($LegacyRoot)
$TargetRoot = [System.IO.Path]::GetFullPath($TargetRoot)
$EnvironmentRoot = [System.IO.Path]::GetFullPath($EnvironmentRoot)
if ($TargetRoot -eq $LegacyRoot -or $TargetRoot.StartsWith($LegacyRoot + "\", [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "The managed target must not be inside the legacy application."
}
foreach ($path in @($TemplateRoot, $LegacyRoot)) {
  if (!(Test-Path -LiteralPath $path -PathType Container)) { throw "Required source is missing: $path" }
}
if ((Get-Content -LiteralPath (Join-Path $LegacyRoot "VERSION") -Raw).Trim() -ne "1.3.4") {
  throw "Only reading-ai-tts 1.3.4 can be migrated by this release."
}

New-Item -ItemType Directory -Force -Path $TargetRoot,$EnvironmentRoot | Out-Null
$resolvedTarget = (Resolve-Path -LiteralPath $TargetRoot).Path
if (!$resolvedTarget.StartsWith("F:\", [System.StringComparison]::OrdinalIgnoreCase) -and !$resolvedTarget.StartsWith($env:LOCALAPPDATA, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Unexpected managed runtime target: $resolvedTarget"
}

Write-Host "Copying PCbox-managed engine source..."
$excludedTemplatePaths = @(
  (Join-Path $TemplateRoot ".venv"),
  (Join-Path $TemplateRoot "models"),
  (Join-Path $TemplateRoot "voices"),
  (Join-Path $TemplateRoot "cache"),
  (Join-Path $TemplateRoot "runtime")
)
& robocopy $TemplateRoot $TargetRoot /E /R:2 /W:1 /XD $excludedTemplatePaths /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -gt 7) { throw "Engine source copy failed with robocopy exit code $LASTEXITCODE" }

foreach ($asset in @("models", "voices")) {
  $source = if ($asset -eq "models") { Join-Path $LegacyRoot "runtime\models" } else { Join-Path $LegacyRoot $asset }
  $destination = Join-Path $TargetRoot $asset
  if (Test-Path -LiteralPath $source) {
    Write-Host "Copying $asset..."
    & robocopy $source $destination /E /COPY:DAT /DCOPY:DAT /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -gt 7) { throw "$asset copy failed with robocopy exit code $LASTEXITCODE" }
  }
}
New-Item -ItemType Directory -Force -Path (Join-Path $TargetRoot "cache"),(Join-Path $TargetRoot "runtime") | Out-Null

$uv = (Get-Command uv.exe -ErrorAction SilentlyContinue).Source
if (!$uv) { throw "uv.exe is required to rebuild the Python 3.10 environment." }
$env:UV_CACHE_DIR = Join-Path $EnvironmentRoot "uv-cache"
$env:UV_PYTHON_INSTALL_DIR = Join-Path $EnvironmentRoot "python"
$env:UV_PROJECT_ENVIRONMENT = Join-Path $TargetRoot ".venv"
New-Item -ItemType Directory -Force -Path $env:UV_CACHE_DIR,$env:UV_PYTHON_INSTALL_DIR | Out-Null

Write-Host "Rebuilding Python 3.10 / CUDA environment..."
Push-Location (Join-Path $TargetRoot "vendor\index-tts")
try {
  & $uv sync --frozen --no-install-project
  if ($LASTEXITCODE -ne 0) { throw "uv sync failed with exit code $LASTEXITCODE" }
} finally { Pop-Location }
$python = Join-Path $TargetRoot ".venv\Scripts\python.exe"
& $uv pip install --python $python --no-deps --require-hashes -r (Join-Path $TargetRoot "requirements-app-overlay.txt")
if ($LASTEXITCODE -ne 0) { throw "Application dependency overlay installation failed." }
& $python (Join-Path $TargetRoot "scripts\verify-runtime-dependencies.py") --requirements (Join-Path $TargetRoot "requirements-app.txt")
if ($LASTEXITCODE -ne 0) { throw "Managed Python runtime verification failed." }

$marker = [ordered]@{
  schemaVersion = 1
  product = "PCbox"
  source = "reading-ai-tts"
  sourceVersion = "1.3.4"
  managedAt = [DateTimeOffset]::Now.ToString("o")
  legacyRoot = $LegacyRoot
}
[System.IO.File]::WriteAllText((Join-Path $TargetRoot "managed-runtime.json"), ($marker | ConvertTo-Json -Depth 3) + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding($false)))
[System.IO.File]::WriteAllText((Join-Path $EnvironmentRoot "环境说明.txt"), "此目录由 PCbox 使用，保存可复用的 Python 3.10、uv 下载缓存和 AI 朗读运行环境依赖。项目源码、模型和用户音色不放在这里。`r`n", (New-Object System.Text.UTF8Encoding($false)))
Write-Host "PCbox managed AI reading runtime is ready: $TargetRoot"
