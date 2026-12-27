"""PNG screenshots in test-results/shots-png -> small WebP files in public/intro."""
import pathlib
from PIL import Image
root = pathlib.Path(__file__).parent.parent; out = root / 'public/intro'; out.mkdir(exist_ok=True)
for f in sorted((root / 'test-results/shots-png').glob('*.png')):
    im = Image.open(f).convert('RGB'); wide = f.stem.endswith('-wide')
    im.thumbnail((1920, 1920) if wide else (780, 1700)); im.save(out / f'{f.stem}.webp', quality=78, method=6); print(f.stem, (out / f'{f.stem}.webp').stat().st_size)
