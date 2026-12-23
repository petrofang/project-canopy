"""Encodes the raw pixels painted by generate.mjs as webp files in public/textures.

Needs Pillow. Usage: python art/encode.py [--sheet out.png] [name ...]
A contact sheet (--sheet) shows the named albedos side by side for a quick look.
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / ".cache"
OUT = ROOT.parent / "public" / "textures"


def load(name: str) -> tuple[dict, tuple[int, int]]:
    info = json.loads((CACHE / f"{name}.json").read_text())
    return info, (info["w"], info["h"])


def encode(name: str) -> int:
    info, size = load(name)
    folder = OUT / info["kind"]
    folder.mkdir(parents=True, exist_ok=True)
    if info.get("raw"):
        # Measurements, not a picture: every channel must survive exactly.
        path = folder / f"{name}.webp"
        Image.frombytes("RGBA", size, (CACHE / f"{name}.rgb").read_bytes()).save(path, lossless=True, exact=True, method=6)
        return path.stat().st_size
    opts = info["encode"]

    def save(img: Image.Image, suffix: str, quality: int) -> int:
        path = folder / f"{name}{suffix}.webp"
        # exact keeps the colour under transparent pixels, which mipmaps would otherwise bleed as a dark fringe.
        img.save(path, quality=quality, method=6, exact=True, alpha_quality=70, use_sharp_yuv=True)
        return path.stat().st_size

    rgb = Image.frombytes("RGBA", size, (CACHE / f"{name}.rgb").read_bytes())
    detail = Image.frombytes("RGBA", size, (CACHE / f"{name}.detail").read_bytes()).convert("RGB")
    ground = info["kind"] == "ground"
    total = save(rgb if info["alpha"] else rgb.convert("RGB"), "", opts.get("albedo", 82 if ground else 88))
    if ground:
        half = (size[0] // 2, size[1] // 2)
        total += save(detail.resize(half, Image.Resampling.BOX), "_detail", opts.get("detail", 90))
        height = Image.frombytes("L", size, (CACHE / f"{name}.height").read_bytes())
        total += save(height.resize(half, Image.Resampling.BOX), "_height", 60)
    else:
        total += save(detail, "_detail", opts.get("detail", 84))
    return total


def sheet(names: list[str], path: str) -> None:
    tiles = []
    for n in names:
        _, size = load(n)
        tiles.append(Image.frombytes("RGBA", size, (CACHE / f"{n}.rgb").read_bytes()).convert("RGB"))
    img = Image.new("RGB", (sum(t.width for t in tiles), max(t.height for t in tiles)))
    x = 0
    for t in tiles:
        img.paste(t, (x, 0))
        x += t.width
    img.save(path)


def main() -> None:
    args = sys.argv[1:]
    sheet_path = None
    if args[:1] == ["--sheet"]:
        sheet_path, args = args[1], args[2:]
    names = args or sorted(p.stem for p in CACHE.glob("*.json"))
    total = 0
    for n in names:
        size = encode(n)
        total += size
        print(f"{n:20} {size / 1024:7.0f} KB")
    print(f"{'total':20} {total / 1024 / 1024:7.2f} MB")
    if sheet_path:
        sheet(names, sheet_path)


main()
