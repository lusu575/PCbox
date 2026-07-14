$ErrorActionPreference = "Stop"

$Root = [System.IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$Vendor = Join-Path $Root "vendor\index-tts"
$App = Join-Path $Root "app"
$Runtime = Join-Path $Root "runtime"
$Cache = Join-Path $Root "cache"
$Python = Join-Path $Root ".venv\Scripts\python.exe"
$Manifest = Join-Path $Root "requirements-app.txt"
$Verifier = Join-Path $Root "scripts\verify-runtime-dependencies.py"
. (Join-Path $Root "scripts\runtime-common.ps1")

$accessToken = Initialize-ReadingTtsAccessToken -Root $Root
if (Test-ReadingTtsHealth -AccessToken $accessToken -TimeoutSec 2) {
  Write-Host "PCbox AI reading service is already running."
  exit 0
}
if (!(Test-Path -LiteralPath $Python -PathType Leaf)) {
  throw "PCbox AI reading runtime is missing. Run the managed migration first: $Python"
}
if (!(Test-Path -LiteralPath $Manifest -PathType Leaf) -or !(Test-Path -LiteralPath $Verifier -PathType Leaf)) {
  throw "PCbox AI reading dependency manifests are missing."
}

$env:READING_TTS_TOKEN = $accessToken
$env:READING_TTS_TOOL_ROOT = $Root
$env:READING_TTS_DATA_ROOT = $Root
$env:INDEXTTS2_MODEL_DIR = Join-Path $Root "models\IndexTTS-2"
$env:READING_TTS_VOICE_ROOT = Join-Path $Root "voices"
$env:READING_TTS_CACHE = $Cache
$env:READING_TTS_HOST = "0.0.0.0"
$env:READING_TTS_PORT = "7865"
$env:READING_TTS_MAX_CHARS = "2000"
$env:READING_TTS_USE_EMOTION_TEXT = "0"
$env:READING_TTS_ROLE_SPLIT = "0"
$env:READING_TTS_AUTO_WARMUP = "1"
$env:READING_TTS_STREAM = "1"
$env:READING_TTS_STREAM_SEGMENT_TOKENS = "120"
$env:READING_TTS_DIFFUSION_STEPS = "12"
$env:READING_TTS_CFG_RATE = "0"
$env:READING_TTS_CACHE_MAX_GB = "12"
$env:READING_TTS_FP16 = "1"
$env:READING_TTS_CUDA_KERNEL = "0"
$env:APPDATA = Join-Path $Runtime "appdata\roaming"
$env:LOCALAPPDATA = Join-Path $Runtime "appdata\local"
$env:PYTHONPATH = "$App;$Vendor"
$env:PYTHONUNBUFFERED = "1"
$env:READING_TTS_INSTANCE_ID = [Guid]::NewGuid().ToString("D")
$env:READING_TTS_INSTANCE_ROOT = $Root

New-Item -ItemType Directory -Force -Path $Cache,$Runtime,$env:APPDATA,$env:LOCALAPPDATA | Out-Null
Set-ReadingTtsPrivateAcl -Path $Runtime
Set-ReadingTtsPrivateAcl -Path $Cache

Set-Location $Vendor
& $Python "$App\server.py"
