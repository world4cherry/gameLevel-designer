"""Read two mainline builds independently, scan private markers and unpack ZIP A.

Run in workshop with python -B experiments/at18-unpack.py <build-A> <build-B> <new-directory>
The verifier consumes trusted, locally generated outputs only.
"""
import hashlib
import json
import re
import runpy
import sys
import zipfile
from pathlib import Path


def sha(data):
    return hashlib.sha256(data).hexdigest()


CONTROL = re.compile(
    rb'\b(?:CT_INTERNAL|CT_CLOSED|CT_TIME|CT_TIMER|CT_COMMAND|CT_UNCONFIRMED|controlledSession|ControlledTime)\b'
    rb'|window\s*(?:\.\s*ct\b|\[\s*["\x27]ct["\x27]\s*\])|qa/ct-(?:plan|drive)')
PRIVATE = re.compile(
    rb'(?:\b(?:L0[123]|lab|gallery)@[1-9]\d*|fly-left|fly-right|held-mug|misaligned-row|blocked-car|'
    rb'["\x27]?steps["\x27]?\s*:\s*\[\s*\{|["\x27]?winCondition["\x27]?\s*:\s*\{\s*["\x27]?type["\x27]?\s*:\s*["\x27])')


def scan(name, data, private):
    assert not re.search(r'(^|/)(qa|controlled|ct-browser|private|.*\.frames\.json|.*\.map)(/|$)', name), name
    if name.endswith('.glb'):
        return
    assert not CONTROL.search(data), 'controlled entry point in ' + name
    if private and not name.startswith('node_modules/'):
        assert not PRIVATE.search(data), 'private sample in ' + name


def main(a, b, out):
    assert a != b and not a.samefile(b)
    check = runpy.run_path(str(Path(__file__).with_name('verify-author-zip.py')))['check']
    meta = check(a)
    assert meta == check(b), 'different build inputs, tools, players or ZIP bytes'
    name = 'AI-Level-Authoring-v' + meta['version'] + '.zip'
    assert not (a/name).samefile(b/name)
    assert meta['origin']['branch'] == 'main'
    builds = {}
    for root in ('dist', 'dist-test', 'dist-desk'):
        assert (Path(root)/'index.html').is_file(), root
        files = {}
        for path in Path(root).rglob('*'):
            if path.is_file():
                data = path.read_bytes()
                scan(path.as_posix(), data, False)
                files[path.relative_to(root).as_posix()] = sha(data)
        builds[root] = files
    out.mkdir()
    kit = out / 'kit'
    kit.mkdir()
    with zipfile.ZipFile(a/name) as archive:
        for key in archive.namelist():
            assert all(part not in ('', '.', '..') and not part.endswith(('.', ' ')) for part in key.split('/'))
            data = archive.read(key)
            scan(key, data, True)
            target = kit/key
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('xb') as dest:
                dest.write(data)
            assert sha(target.read_bytes()) == sha(data), key
        assert len([f for f in kit.rglob('*') if f.is_file()]) == meta['files']
    report = {'schemaVersion': 1, 'builds': [str(a), str(b)], 'sources': meta['origin'],
              'players': meta['players'], 'files': meta['files'], 'zip': meta['sha256'],
              'contents': meta['contents'], 'main': builds}
    (out/'unpack.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('verified, scanned and extracted', meta['sha256'], kit)


if __name__ == '__main__':
    if not __debug__ or len(sys.argv) != 4:
        sys.exit('python -B experiments/at18-unpack.py <build-A> <build-B> <new-directory> (no -O)')
    main(*(Path(p).resolve() for p in sys.argv[1:]))
