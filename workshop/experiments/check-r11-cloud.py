"""Offline operator check only. Keep this file and its output out of author sessions."""
from collections import Counter
from hashlib import file_digest, sha256
import json
from pathlib import Path, PurePosixPath
import re
import struct
import sys
import zipfile

MAIN = Path(__file__).resolve().parents[2]
HISTORY = MAIN / 'production' / 'levels'
PRIVATE = re.compile(r'(^|/)(?:\.git|\.cache|\.author-check|projects|production|levels|reports|'
                     r'experiments|evidence|selfcheck|output|private|parent|sources|workbench|'
                     r'(?:task|level|solution|acceptance|layout|plan|art|approval)\.json|preview\.webp)(/|$)', re.I)
SIGNAL = re.compile(rb'\b(?:L0[123]|E03|H10|P01|C03|WORKSHOP_KIT_HASH)\b|/workbench/|/production/|'
                    rb'/levels/L0[123]|["\x27](?:steps|cases)["\x27]\s*:\s*\[\s*\{')
NESTED = {'.tar', '.zip', '.gz', '.tgz', '.rar', '.7z', '.map', '.br'}
IMAGES = {'.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.avif'}


def check(value, detail):
    if not value:
        raise ValueError(detail)


def review(archive):
    prior = [path for path in HISTORY.glob('*/*/*') if path.is_file() and
             path.name in ('level.json', 'acceptance.json', 'solution.json', 'layout.json',
                           'art.json', 'preview.webp')]
    check(prior, 'Missing prior material for comparison')
    old = {sha256(path.read_bytes()).digest() for path in prior}
    counts = Counter()
    extras = 0
    with zipfile.ZipFile(archive) as z:
        check(not z.comment, 'Archive comment')
        check(len(set(k.casefold() for k in z.namelist())) == len(z.namelist()), 'Duplicate entry')
        kit = json.loads(z.read('runtime/kit.json'))
        check(kit['scope'] == 'local' and kit['schemaVersion'] == 1 and kit['budget'] == {}, 'Kit type')
        for info in z.infolist():
            name = info.filename
            suffix = PurePosixPath(name).suffix.lower()
            check(not info.comment and not info.extra, name)
            check(not PRIVATE.search(name) and suffix not in NESTED, name)
            data = z.read(info)
            check(sha256(data).digest() not in old, name)
            if name.startswith('node_modules/'):
                counts['vendor'] += 1
                counts['vendorImages'] += suffix in IMAGES
                counts['vendorSkillDocs'] += name.endswith('/SKILL.md')
                continue
            check(suffix not in IMAGES, name)
            if suffix == '.glb':
                magic, version, length, size, kind = struct.unpack_from('<4s4I', data)
                check((magic, version, length, kind) == (b'glTF', 2, len(data), 0x4E4F534A), name)
                data = data[20:20+size]
                gltf = json.loads(data)
                check(not any('uri' in item for key in ['buffers', 'images'] for item in gltf.get(key, [])), name)
                counts['glb'] += 1
                counts['glbWithImages'] += bool(gltf.get('images'))
                extras += len(re.findall(rb'"extras"\s*:\s*\{', data))
            else:
                counts['otherNonVendor'] += 1
            check(not SIGNAL.search(data), name)
    with archive.open('rb') as file:
        digest = file_digest(file, 'sha256').hexdigest()
    return dict(scope='ordinary-archive-screen-only', sha256=digest,
                entries=len(z.namelist()), historyFiles=dict(Counter(path.name for path in prior)),
                counts=dict(counts), glbExtrasBlocks=extras, knownByteMatches=0,
                privatePaths=0, signalHitsOutsideVendor=0, formalV03='pending', readyFor52=False)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('python check-r11-cloud.py <ordinary author ZIP>')
    print(json.dumps(review(Path(sys.argv[1])), indent=2))
