from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "docs" / "design" / "imagegen"
PC_MASTER = DESIGN / "pcbox-icon-master.png"
MOBILE_MASTER = DESIGN / "mobile-box-icon-master.png"
PC_RESOURCES = ROOT / "apps" / "pcbox" / "resources"
PC_PUBLIC = ROOT / "apps" / "pcbox" / "src" / "renderer" / "public"
MOBILE_PUBLIC = ROOT / "apps" / "mobile-box" / "public"
ANDROID_RES = ROOT / "apps" / "mobile-box" / "android" / "app" / "src" / "main" / "res"


def square(image: Image.Image) -> Image.Image:
    side = min(image.size)
    left = (image.width - side) // 2
    top = (image.height - side) // 2
    return image.crop((left, top, left + side, top + side)).convert("RGBA")


def contain(image: Image.Image, size: tuple[int, int], ratio: float = 0.72) -> Image.Image:
    target = Image.new("RGBA", size, (0, 0, 0, 0))
    max_width = max(1, int(size[0] * ratio))
    max_height = max(1, int(size[1] * ratio))
    copy = image.copy()
    copy.thumbnail((max_width, max_height), Image.Resampling.LANCZOS)
    target.alpha_composite(copy, ((size[0] - copy.width) // 2, (size[1] - copy.height) // 2))
    return target


def remove_orange_background(image: Image.Image) -> Image.Image:
    rgba = square(image)
    pixels = rgba.load()
    for y in range(rgba.height):
        for x in range(rgba.width):
            red, green, blue, alpha = pixels[x, y]
            orange = red > 120 and red > green * 1.15 and red > blue * 1.35 and green > blue
            if orange:
                pixels[x, y] = (red, green, blue, 0)
            elif alpha:
                pixels[x, y] = (red, green, blue, 255)
    alpha = rgba.getchannel("A").filter(ImageFilter.GaussianBlur(0.7))
    rgba.putalpha(alpha)
    box = rgba.getbbox()
    return rgba.crop(box) if box else rgba


def rounded_mask(size: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    return mask


def build_windows_icon() -> None:
    PC_RESOURCES.mkdir(parents=True, exist_ok=True)
    PC_PUBLIC.mkdir(parents=True, exist_ok=True)
    icon = square(Image.open(PC_MASTER))
    icon.resize((512, 512), Image.Resampling.LANCZOS).save(PC_RESOURCES / "icon.png")
    icon.resize((256, 256), Image.Resampling.LANCZOS).save(PC_PUBLIC / "icon.png")
    icon.save(
        PC_RESOURCES / "icon.ico",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )


def build_android_icons() -> Image.Image:
    MOBILE_PUBLIC.mkdir(parents=True, exist_ok=True)
    master = square(Image.open(MOBILE_MASTER))
    foreground = remove_orange_background(master)
    master.resize((512, 512), Image.Resampling.LANCZOS).save(MOBILE_PUBLIC / "icon.png")

    densities = {
        "mdpi": (48, 108),
        "hdpi": (72, 162),
        "xhdpi": (96, 216),
        "xxhdpi": (144, 324),
        "xxxhdpi": (192, 432),
    }
    for density, (legacy_size, foreground_size) in densities.items():
        folder = ANDROID_RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        legacy = master.resize((legacy_size, legacy_size), Image.Resampling.LANCZOS)
        legacy.save(folder / "ic_launcher.png")
        round_icon = legacy.copy()
        round_icon.putalpha(rounded_mask(legacy_size))
        round_icon.save(folder / "ic_launcher_round.png")
        contain(foreground, (foreground_size, foreground_size), 0.7).save(
            folder / "ic_launcher_foreground.png"
        )
    return foreground


def build_android_splashes(foreground: Image.Image) -> None:
    splash_files = list(ANDROID_RES.glob("drawable*/splash.png"))
    for path in splash_files:
        with Image.open(path) as existing:
            size = existing.size
        canvas = Image.new("RGBA", size, "#082f28")
        mark = contain(foreground, size, 0.28)
        canvas.alpha_composite(mark)
        canvas.convert("RGB").save(path, optimize=True)


if __name__ == "__main__":
    build_windows_icon()
    mobile_foreground = build_android_icons()
    build_android_splashes(mobile_foreground)
    print("PCbox 与 手机box 图标资源已生成。")
