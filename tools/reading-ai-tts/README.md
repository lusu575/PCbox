# 手机AI朗读小说运行时适配点

PCbox `0.0.1` 不复制约 18 GB 的模型、Python 虚拟环境与缓存。桌面端默认连接现有来源目录：

```text
F:\AI\reading-ai-tts
```

PCbox 的「手机AI朗读小说」Tab 通过受限适配器调用该目录中的 `start.ps1`、`stop.ps1` 和本地 FastAPI 管理接口。用户可以在 Tab 中重新选择运行目录。

正式迁入此位置前必须按 [迁移文档](../../docs/READING_AI_TTS_MIGRATION.md) 重建虚拟环境、保留 IndexTTS2 六类补丁，并排除模型、缓存、令牌、PID、锁和隧道状态。来源版本固定记录为 `1.3.4`，PCbox 产品版本独立从 `0.0.1` 开始。
