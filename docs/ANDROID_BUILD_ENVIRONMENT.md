# Android 通用构建环境

手机box 使用项目外的共享 Android 工具链，默认位置为 `F:\DevEnvironments\Android`。JDK、SDK 和 Gradle 缓存不得复制进仓库。

## 一键配置

```powershell
powershell -ExecutionPolicy Bypass -File F:\PCbox\scripts\setup-android-env.ps1
```

脚本会安装并配置：

- Eclipse Temurin JDK 21；
- Android SDK Command-line Tools；
- Android API 36、Build Tools 35.0.0/36.0.0 与 Platform Tools；
- 位于 F 盘的 Gradle 通用缓存；
- `JAVA_HOME`、`ANDROID_HOME`、`ANDROID_SDK_ROOT` 和 `GRADLE_USER_HOME` 用户环境变量。

环境根目录内的 `环境说明.txt` 用中文解释每个文件夹的用途和修复命令。Android 工程只保留被 Git 忽略的 `local.properties` 来指向共享 SDK。

## 构建手机box

```powershell
pnpm --filter @pcbox/mobile-box build
pnpm --filter @pcbox/mobile-box cap:sync
cd apps/mobile-box/android
.\gradlew.bat assembleDebug
```

直接安装测试使用 debug APK；正式分发前需要配置独立的 Android 发布签名，不得把密钥写入仓库。
