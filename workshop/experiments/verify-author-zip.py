"""Independent ZIP32 readback. Run from a trusted build host before installing."""
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check(folder):
    report = json.loads((folder / 'build.json').read_bytes())
    name = 'AI-Level-Authoring-v' + report['version'] + '.zip'
    assert Path(name).name == name
    archive = folder / name
    assert archive.stat().st_size == report['bytes']
    assert digest(archive.read_bytes()) == report['sha256']
    assert (folder / 'SHA256SUMS').read_text().strip() == report['sha256'] + '  ' + name
    with zipfile.ZipFile(archive) as z:
        names = z.namelist()
        assert len(set(k.casefold() for k in names)) == len(names) == report['files']
        assert sorted(names) == names
        contents = z.read('CONTENTS.sha256')
        assert digest(contents) == report['contents']
        rows = contents.decode().splitlines()
        assert len(rows) == len(names) - 1
        hashes = {v[66:]: v[:64] for v in rows}
        assert set(hashes) == set(names) - {'CONTENTS.sha256'}
        fixed = json.loads(z.read('runtime-manifest.json'))
        assert set(fixed) == {n for n in names if n.split('/')[0] in
                              ('runtime', 'licenses', 'tools', 'node_modules')}
        assert digest(z.read('package-lock.json')) == report['authorLock']
        assert len([n for n in names if n.endswith('.glb')]) == report['audit']['models']
        for info in z.infolist():
            key = info.filename
            assert not re.search(r'(^|/)(\.git|\.cache|projects|production|reports|experiments|evidence|selfcheck|output|approval|private|task\.json|solution\.json|acceptance\.json|level\.json|layout\.json|plan\.json|workbench|\.env|\.\.)(/|$)', key, re.I), key
            assert not key.startswith('/') and '\\' not in key and ':' not in key
            assert info.date_time == (1980, 1, 1, 0, 0, 0)
            data = z.read(key)
            assert data == (folder / archive.stem / key).read_bytes(), key
            if key != 'CONTENTS.sha256':
                assert digest(data) == hashes[key], key
            if key in fixed:
                assert fixed[key] == [len(data), hashes[key]], key
        for label, subdir in [('release', 'dist'), ('observe', 'dist-test')]:
            prefix = 'runtime/' + subdir + '/'
            manifest = z.read('runtime/' + subdir + '.tsv')
            assert digest(manifest) == report['players'][label]
            assert manifest == ''.join(
                f'{hashes[k]}\t{z.getinfo(k).file_size}\t{k[len(prefix):]}\n'
                for k in names if k.startswith(prefix)).encode()
        print(report['sha256'], len(names), len(fixed), folder)
    return report


if __name__ == '__main__':
    if not __debug__ or len(sys.argv) < 2:
        raise SystemExit('python verify-author-zip.py <new build dir> [second build dir ...] (no -O)')
    reference = check(Path(sys.argv[1]))
    for target in sys.argv[2:]:
        assert reference == check(Path(target)), 'Different build evidence or SHA-256'
