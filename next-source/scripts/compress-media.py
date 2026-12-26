"""Compress images referenced by content.json to WebP (longest edge 1600px, quality 88).

Originals are kept. content.json is updated, and app/media-map.json records old URL -> new URL
so drafts and backups that still use the originals keep working. Requires Pillow.
"""
import hashlib, io, json, re
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
MEDIA = ROOT.parent / 'site' / 'assets' / 'media'
BASE = '/PR_Portfolio/assets/media/'
CONTENT, MAP = ROOT / 'content.json', ROOT / 'app' / 'media-map.json'


def compress(source):
    with Image.open(source) as image:
        if getattr(image, 'n_frames', 1) > 1:
            return None
        icc = image.info.get('icc_profile')
        image = ImageOps.exif_transpose(image)
        if image.mode not in ('RGB', 'RGBA'):
            image = image.convert('RGBA' if 'transparency' in image.info else 'RGB')
        image.thumbnail((1600, 1600), Image.LANCZOS)
        out = io.BytesIO()
        image.save(out, 'WEBP', quality=88, method=6, icc_profile=icc)
    data = out.getvalue()
    # Re-encoding is only worth the quality loss when it saves at least 20%.
    return data if len(data) <= source.stat().st_size * 0.8 else None


text = CONTENT.read_text(encoding='utf-8')
mapping = json.loads(MAP.read_text(encoding='utf-8')) if MAP.exists() else {}
before = after = 0
for name in sorted(set(re.findall(re.escape(BASE) + r'([a-f0-9]{24}\.(?:png|jpe?g|webp))', text))):
    if BASE + name in mapping.values():
        continue  # already a compressed copy
    data = compress(MEDIA / name)
    if data:
        target = hashlib.sha256(data).hexdigest()[:24] + '.webp'
        (MEDIA / target).write_bytes(data)
        mapping[BASE + name] = BASE + target
        before, after = before + (MEDIA / name).stat().st_size, after + len(data)
for source in sorted((ROOT / 'public' / 'ai-game').glob('*.png')):
    data = compress(source)
    if data:
        source.with_suffix('.webp').write_bytes(data)
        mapping['/ai-game/' + source.name] = '/ai-game/' + source.stem + '.webp'
        before, after = before + source.stat().st_size, after + len(data)
for old, new in mapping.items():
    text = text.replace(json.dumps(old), json.dumps(new))
CONTENT.write_text(text, encoding='utf-8', newline='')
MAP.write_text(json.dumps(mapping, indent=1) + '\n', encoding='utf-8', newline='\n')
print(f'{len(mapping)} mapped, {before:,} -> {after:,} bytes')
