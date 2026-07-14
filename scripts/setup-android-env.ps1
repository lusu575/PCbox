param(
    [string]$Root = "F:\DevEnvironments\Android"
)

$ErrorActionPreference = "Stop"
$sdkRoot = Join-Path $Root "sdk"
$jdkRoot = Join-Path $Root "jdk"
$downloadRoot = Join-Path $Root "downloads"
$stagingRoot = Join-Path $Root "staging"
$gradleHome = Join-Path $Root "gradle-user-home"
$androidToolsUrl = "https://dl.google.com/android/repository/commandlinetools-win-14742923_latest.zip"
$jdkUrl = "https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse?project=jdk"

function Assert-UnderRoot([string]$Path) {
    $rootPath = [System.IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
    $targetPath = [System.IO.Path]::GetFullPath($Path)
    if (-not $targetPath.StartsWith($rootPath, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "拒绝操作环境目录之外的路径：$targetPath"
    }
}

function Get-Archive([string]$Url, [string]$Destination) {
    if (Test-Path -LiteralPath $Destination) {
        Write-Host "复用已下载文件：$Destination"
        return
    }
    Write-Host "下载：$Url"
    & curl.exe --fail --location --retry 3 --output $Destination $Url
    if ($LASTEXITCODE -ne 0) {
        throw "下载失败：$Url"
    }
}

New-Item -ItemType Directory -Force -Path $Root, $sdkRoot, $jdkRoot, $downloadRoot, $stagingRoot, $gradleHome | Out-Null

$javaHome = Get-ChildItem -LiteralPath $jdkRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName "bin\java.exe") } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1 -ExpandProperty FullName

if (-not $javaHome) {
    $jdkArchive = Join-Path $downloadRoot "temurin-jdk-21-windows-x64.zip"
    Get-Archive -Url $jdkUrl -Destination $jdkArchive
    Expand-Archive -LiteralPath $jdkArchive -DestinationPath $jdkRoot -Force
    $javaHome = Get-ChildItem -LiteralPath $jdkRoot -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName "bin\java.exe") } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $javaHome) {
    throw "JDK 21 解压后未找到 java.exe"
}

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:GRADLE_USER_HOME = $gradleHome
$env:Path = "$javaHome\bin;$sdkRoot\platform-tools;$sdkRoot\cmdline-tools\latest\bin;$env:Path"

$sdkManager = Join-Path $sdkRoot "cmdline-tools\latest\bin\sdkmanager.bat"
if (-not (Test-Path -LiteralPath $sdkManager)) {
    $toolsArchive = Join-Path $downloadRoot "commandlinetools-win-14742923_latest.zip"
    $toolsStaging = Join-Path $stagingRoot "command-line-tools"
    $latestRoot = Join-Path $sdkRoot "cmdline-tools\latest"
    Get-Archive -Url $androidToolsUrl -Destination $toolsArchive
    Assert-UnderRoot $toolsStaging
    Assert-UnderRoot $latestRoot
    if (Test-Path -LiteralPath $toolsStaging) {
        Remove-Item -LiteralPath $toolsStaging -Recurse -Force
    }
    New-Item -ItemType Directory -Force -Path $toolsStaging, $latestRoot | Out-Null
    Expand-Archive -LiteralPath $toolsArchive -DestinationPath $toolsStaging -Force
    Copy-Item -Path (Join-Path $toolsStaging "cmdline-tools\*") -Destination $latestRoot -Recurse -Force
}

1..20 | ForEach-Object { "y" } | & $sdkManager "--sdk_root=$sdkRoot" --licenses | Out-Host
& $sdkManager "--sdk_root=$sdkRoot" "platform-tools" "platforms;android-36" "build-tools;35.0.0" "build-tools;36.0.0"
if ($LASTEXITCODE -ne 0) {
    throw "Android SDK 组件安装失败"
}

[Environment]::SetEnvironmentVariable("JAVA_HOME", $javaHome, "User")
[Environment]::SetEnvironmentVariable("ANDROID_HOME", $sdkRoot, "User")
[Environment]::SetEnvironmentVariable("ANDROID_SDK_ROOT", $sdkRoot, "User")
[Environment]::SetEnvironmentVariable("GRADLE_USER_HOME", $gradleHome, "User")

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$pathEntries = @("$javaHome\bin", "$sdkRoot\platform-tools", "$sdkRoot\cmdline-tools\latest\bin")
$currentEntries = @($userPath -split ';' | Where-Object { $_ })
foreach ($entry in $pathEntries) {
    if (-not ($currentEntries | Where-Object { $_.TrimEnd('\') -ieq $entry.TrimEnd('\') })) {
        $currentEntries += $entry
    }
}
[Environment]::SetEnvironmentVariable("Path", ($currentEntries -join ';'), "User")

$notes = @"
Android 通用开发环境说明
========================

这个目录不是 PCbox 项目源码，而是 F 盘上的通用 Android 构建环境，可供其他 Android 项目共同使用。

目录用途：
- jdk\：Eclipse Temurin JDK 21，供 Gradle 和 Android 构建工具运行。
- sdk\：Android SDK，包含命令行工具、API 36 平台、Build Tools 35.0.0/36.0.0 和 adb。
- gradle-user-home\：Gradle 下载的发行包与依赖缓存，避免占用 C 盘。
- downloads\：JDK 与 Android 命令行工具的原始安装压缩包，便于校验或重装。
- staging\：安装过程临时展开目录；不属于项目源码。

已配置的用户环境变量：
- JAVA_HOME=$javaHome
- ANDROID_HOME=$sdkRoot
- ANDROID_SDK_ROOT=$sdkRoot
- GRADLE_USER_HOME=$gradleHome

PCbox 项目位置：F:\PCbox
手机box Android 工程：F:\PCbox\apps\mobile-box\android

重新安装或修复：
powershell -ExecutionPolicy Bypass -File F:\PCbox\scripts\setup-android-env.ps1

说明：SDK 与 JDK 是通用环境，不要复制进项目目录，也不要提交到 Git。
"@
Set-Content -LiteralPath (Join-Path $Root "环境说明.txt") -Value $notes -Encoding UTF8

$localProperties = "sdk.dir=" + ($sdkRoot -replace '\\', '/')
Set-Content -LiteralPath "F:\PCbox\apps\mobile-box\android\local.properties" -Value $localProperties -Encoding ASCII

Write-Host "Android 通用环境已就绪：$Root"
& (Join-Path $javaHome "bin\java.exe") -version
& $sdkManager "--sdk_root=$sdkRoot" --list_installed


