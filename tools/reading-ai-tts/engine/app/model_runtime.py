from __future__ import annotations

from pathlib import Path


REQUIRED_MODEL_RELATIVE_FILES = (
    "config.yaml",
    "bpe.model",
    "gpt.pth",
    "s2mel.pth",
    "wav2vec2bert_stats.pt",
    "feat1.pt",
    "feat2.pt",
    "hf_cache/w2v-bert-2.0/config.json",
    "hf_cache/w2v-bert-2.0/preprocessor_config.json",
    "hf_cache/w2v-bert-2.0/model.safetensors",
    "hf_cache/semantic_codec_model.safetensors",
    "hf_cache/campplus_cn_common.bin",
    "hf_cache/bigvgan/config.json",
    "hf_cache/bigvgan/bigvgan_generator.pt",
)

TEXT_EMOTION_MODEL_RELATIVE_FILES = (
    "qwen0.6bemo4-merge/config.json",
    "qwen0.6bemo4-merge/model.safetensors",
    "qwen0.6bemo4-merge/tokenizer.json",
)


def _is_nonempty_file(path: Path) -> bool:
    try:
        return path.is_file() and path.stat().st_size > 0
    except OSError:
        return False


def missing_model_files(model_dir: Path, *, include_text_emotion: bool = False) -> list[str]:
    required = REQUIRED_MODEL_RELATIVE_FILES
    if include_text_emotion:
        required += TEXT_EMOTION_MODEL_RELATIVE_FILES
    return [
        str(model_dir / relative)
        for relative in required
        if not _is_nonempty_file(model_dir / relative)
    ]


def auxiliary_model_paths(model_dir: Path) -> dict[str, str]:
    cache = model_dir / "hf_cache"
    return {
        "w2v_bert": str(cache / "w2v-bert-2.0"),
        "semantic_codec": str(cache / "semantic_codec_model.safetensors"),
        "campplus": str(cache / "campplus_cn_common.bin"),
        "bigvgan": str(cache / "bigvgan"),
    }
