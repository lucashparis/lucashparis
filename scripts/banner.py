import json
import math
import random
import sys
from pathlib import Path

from fontTools import subset
from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SIZE = (1200, 600)
FRAMES = 100
FRAME_MS = 80
PORTRAIT_SIZE = 600
PORTRAIT_X = 590
BACKGROUND = (7, 4, 5)
TEXT = (236, 228, 230)
SYMBOL = (13, 0, 0)
THROWN = (255, 225, 220)


def load_font(folder, weight, size):
    return ImageFont.truetype(str(folder / f"JetBrainsMono-{weight}.ttf"), size)


def write_web_font(folder):
    options = subset.Options(flavor="woff2")
    font = subset.load_font(str(folder / "JetBrainsMono-Regular.ttf"), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=[*range(32, 127), 183])
    subsetter.subset(font)
    subset.save_font(font, str(ASSETS / "mono.woff2"), options)


def load_silhouette(glyph):
    image = Image.open(ASSETS / f"{glyph}.png").convert("RGBA")
    flat = Image.alpha_composite(Image.new("RGBA", image.size, "white"), image)
    mask = ImageOps.invert(flat.convert("L"))
    return mask.crop(mask.point(lambda value: 255 if value > 60 else 0).getbbox())


def fit(mask, side):
    ratio = side / max(mask.size)
    return mask.resize((round(mask.width * ratio), round(mask.height * ratio)), Image.LANCZOS)


def fade(mask, opacity):
    return mask.point(lambda value: round(value * opacity))


def write_panel_mark(glyph):
    mask = fit(load_silhouette(glyph), 64)
    mark = Image.new("RGBA", (64, 64), (255, 255, 255, 0))
    mark.paste((255, 255, 255, 255), ((64 - mask.width) // 2, (64 - mask.height) // 2), mask)
    mark.save(ASSETS / f"{glyph}-mark.png", optimize=True)


def build_backdrops(center):
    photo = Image.open(ASSETS / "portrait.jpg").convert("RGB")
    background = Image.open(ASSETS / "background.jpg").convert("RGB")
    person = Image.open(ASSETS / "person-mask.png").convert("L").filter(ImageFilter.GaussianBlur(1))
    symbols = Image.open(ASSETS / "symbols.png").convert("L")
    feather = Image.new("L", (PORTRAIT_SIZE, PORTRAIT_SIZE), 0)
    ImageDraw.Draw(feather).rectangle((110, 0, PORTRAIT_SIZE - 60, PORTRAIT_SIZE - 50), fill=255)
    feather = feather.filter(ImageFilter.GaussianBlur(45))
    for frame in range(FRAMES):
        scene = background.copy()
        scene.paste(SYMBOL, (0, 0), symbols.rotate(-360 * frame / FRAMES, Image.BICUBIC, center=center))
        scene.paste(photo, (0, 0), person)
        backdrop = Image.new("RGB", SIZE, BACKGROUND)
        backdrop.paste(scene.resize(feather.size, Image.LANCZOS), (PORTRAIT_X, 0), feather)
        yield backdrop


def draw_rain(image, sprites, drops, frame):
    height = SIZE[1] + 200
    for x, start, laps, length in drops:
        head = (start + frame * laps * height / FRAMES) % height - 100
        for step in range(length):
            color = (BACKGROUND[0] + int(46 * (1 - step / length)), BACKGROUND[1], BACKGROUND[2])
            image.paste(color, (x, int(head - step * 14)), sprites[(x + step) % 2])


def draw_identity(draw, fonts, config, frame, accent):
    x = 56
    cursor = "_" if (frame // 5) % 2 else " "
    draw.text((x, 190), f"{config['kicker']}{cursor}", font=fonts["small"], fill=accent)
    draw.text((x, 224), config["firstName"], font=fonts["first"], fill=TEXT)
    draw.text((x, 316), config["lastName"], font=fonts["last"], fill=TEXT)
    draw.text((x, 430), "//", font=fonts["role"], fill=accent)
    draw.text((x + 30, 430), config["role"].upper(), font=fonts["role"], fill=(150, 138, 142))
    draw.text((x, 466), config["stack"], font=fonts["small"], fill=(128, 96, 102))


def throw_reveal(plain, identity, star, frame, accent):
    reach = -90 + frame * 26
    if reach > PORTRAIT_X + 40:
        return identity
    image = plain.copy()
    edge = max(0, reach)
    if edge:
        image.paste(identity.crop((0, 0, edge, SIZE[1])), (0, 0))
    turned = star.rotate(-frame * 37, Image.BICUBIC)
    for step, opacity in ((3, 0.18), (2, 0.3), (1, 0.5), (0, 1.0)):
        image.paste(accent if step else THROWN, (reach - 38 - step * 34, 280), fade(turned, opacity))
    return image


def main():
    folder = Path(sys.argv[1])
    config = json.loads((ROOT / "profile.config.json").read_text(encoding="utf-8"))
    accent = ImageColor.getrgb(config["accent"])
    rng = random.Random(7)
    fonts = {
        "small": load_font(folder, "Regular", 14),
        "role": load_font(folder, "Regular", 15),
        "first": load_font(folder, "ExtraBold", 80),
        "last": load_font(folder, "Light", 80),
    }
    shuriken = load_silhouette("shuriken")
    rain = [fit(shuriken, 9), fit(shuriken.rotate(45, Image.BICUBIC, expand=True), 9)]
    star = fit(shuriken, 76)
    drops = [(x, rng.randrange(800), rng.choice((1, 2)), rng.randrange(5, 14)) for x in range(12, PORTRAIT_X - 12, 38)]
    frames = []
    for frame, plain in enumerate(build_backdrops(tuple(config["wheelCenter"]))):
        draw_rain(plain, rain, drops, frame)
        identity = plain.copy()
        draw_identity(ImageDraw.Draw(identity), fonts, config, frame, accent)
        frames.append(throw_reveal(plain, identity, star, frame, accent))
    frames[0].save(
        ASSETS / "hero.webp", save_all=True, append_images=frames[1:], duration=FRAME_MS, loop=0, quality=80, method=4
    )
    write_web_font(folder)
    for name in ("shuriken", "cloud"):
        write_panel_mark(name)


main()
