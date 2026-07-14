# reading-ai-tts 1.3.4 本地补丁基线

来源目录：`F:\AI\reading-ai-tts\vendor\index-tts`

迁入 PCbox 时记录的关键文件 SHA-256：

- `indextts/infer_v2.py`: `C6F3F15038C9B00D7BD8ECC9578110DFA32B108F33C8FEBE047E7C34D4814B9D`
- `indextts/utils/front.py`: `36128F89049371780AD287479B321E1C0550434E7A7A6862C3F485F91F297026`

升级 IndexTTS 上游前必须先比较这两个文件，并复核推理参数兼容、`do_sample`、情绪
模型懒加载、流式内存控制、隐私日志和中文分段行为。不得用上游目录直接覆盖本模板。
