"""Tworzy wielorozmiarową ikonę ICO dla wydania Windows."""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]

source = ROOT / "packaging/icons/hicolor/256x256/apps/kicia-graf.png"
target = ROOT / "packaging/windows/kicia-graf.ico"

sizes = [
    (16, 16),
    (24, 24),
    (32, 32),
    (48, 48),
    (64, 64),
    (128, 128),
    (256, 256),
]

with Image.open(source) as image:
    image.convert("RGBA").save(
        target,
        format="ICO",
        sizes=sizes,
    )

print(f"Utworzono: {target}")
