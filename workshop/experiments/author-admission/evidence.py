"""Private, reproducible AU checks against an independently identified author ZIP."""
import hashlib
import json
import os
import platform
import re
import shutil
import stat
import subprocess
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
MAIN = HERE.parents[2]
CACHE = MAIN / '.cache'
LOCK = CACHE / 'ad-qa-lock' / 'expectations.json'
LOCK_SHA = '4e4544d62c0c26de3745cf812e2ede7d2cd427591eaf5f82554183a9489fbf62'
BASE = LOCK.parent / 'inputs'
INPUTS_MANIFEST = '7d9635db6271671da729d0d33063d39230306345bb61aa5e29802fd92b481ede'
FIXTURE = BASE / 'projects/lens-probe'
INPUT_SHA = {
    1: '14e9a5c40780a4766c8c8e298fe8a0fdba36935e454a3a5ec40f7e75f0e929ea',
    2: 'a76ab0a1cea6d4e777121aac35783993e3176bc619817d516a0deedc995d7535',
}


def require(ok, detail):
    if not ok:
        raise AssertionError(detail)


def now():
    return datetime.now(timezone.utc).isoformat()


def hash_bytes(data):
    return hashlib.sha256(data).hexdigest()


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + '\n'


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('x', encoding='utf-8', newline='\n') as out:
        out.write(encode(obj))


def read(path):
    return json.loads(path.read_bytes())


def expectations():
    require(digest(LOCK) == LOCK_SHA, 'Original private QA lock required')
    frozen = read(LOCK)
    require(digest(BASE / 'SHA256SUMS') == INPUTS_MANIFEST, 'Private references changed')
    for key, sha in frozen['sources'].items():
        if key.startswith('.cache/'):
            target = BASE / key.removeprefix('.cache/author-review-1226/rc24/')
            require(digest(target) == sha, 'Changed baseline ' + key)
    for rev, sha in INPUT_SHA.items():
        require(digest(FIXTURE / f'selfcheck/lens-probe@{rev}.input.json') == sha,
                'Wrong baseline input configuration')
    return frozen


def contents(path):
    result = {}
    for row in path.read_text('utf-8').splitlines():
        require(re.fullmatch(r'[0-9a-f]{64}  .+', row), 'Invalid CONTENTS line')
        name = row[66:]
        require(name not in result, 'Duplicate manifest entry')
        result[name] = row[:64]
    return result


def unpack(archive, sha, destination):
    require(re.fullmatch('[0-9a-f]{64}', sha) and digest(archive) == sha,
            'External SHA-256 mismatch')
    destination.mkdir()
    names = set()
    with ZipFile(archive) as z:
        for info in z.infolist():
            key = info.filename
            parts = key.split('/')
            reserved = re.compile(r'^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)', re.I)
            require(not info.is_dir() and not stat.S_ISLNK(info.external_attr >> 16)
                    and not re.search(r'[\\:\x00-\x1f]', key)
                    and all(part and part[-1] not in '. ' and not reserved.match(part) for part in parts)
                    and key.casefold() not in names, 'Unsafe or duplicate archive member ' + key)
            require(parts[0].casefold() not in {'projects', 'output', '.author-check', '.cache',
                                                '.git', 'workshop', 'reports', 'production'},
                    'Unexpected author content ' + key)
            names.add(key.casefold())
            target = destination / key
            require(target.resolve().is_relative_to(destination), 'Unsafe extraction path')
            target.parent.mkdir(parents=True, exist_ok=True)
            with z.open(info) as source, target.open('xb') as sink:
                shutil.copyfileobj(source, sink)
    expected = contents(destination / 'CONTENTS.sha256')
    expected['CONTENTS.sha256'] = digest(destination / 'CONTENTS.sha256')
    verify_tree(destination, expected)
    return expected


def verify_tree(root, expected):
    actual = {}
    for entry in root.iterdir():
        if entry.name in {'projects', 'output', '.author-check'}:
            continue
        for p in entry.rglob('*') if entry.is_dir() else [entry]:
            require(not p.is_symlink(), 'Unexpected link')
            if p.is_file():
                actual[p.relative_to(root).as_posix()] = digest(p)
    require(actual == expected, 'Changed ZIP files or CONTENTS mismatch')


def snapshot(root):
    """Hash all mutable files, including incomplete attempts, and retain empty directories."""
    rows = {}
    for key in ('projects', 'output', '.author-check'):
        folder = root / key
        if folder.exists():
            rows[key] = 'directory'
            for p in sorted(folder.rglob('*')):
                require(not p.is_symlink() and p.resolve().is_relative_to(root), 'Escaped QA root')
                rows[p.relative_to(root).as_posix()] = 'directory' if p.is_dir() else digest(p)
    return rows


def project_fixture(root):
    work = root / 'projects/lens-probe'
    work.mkdir()
    for d in ['evidence', 'selfcheck', 'data/models']:
        (work / d).mkdir(parents=True)
    for rev in (1, 2):
        for name in ('level', 'solution', 'acceptance'):
            item = f'data/levels/lens-probe/{rev}/{name}.json'
            (work / item).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(FIXTURE / item, work / item)
        item = f'selfcheck/lens-probe@{rev}.input.json'
        shutil.copyfile(FIXTURE / item, work / item)
    return work


class Run:
    def __init__(self, archive, sha, tag, suite):
        require(re.fullmatch(r'[a-z0-9][a-z0-9-]{0,30}', tag), 'Unsafe run id')
        self.lock = expectations()
        self.out = CACHE / 'ad-qa-runs' / tag
        require(self.out.resolve().is_relative_to(CACHE.resolve()), 'Unexpected run location')
        self.out.mkdir(parents=True)
        self.root = self.out / '作者 实包'
        self.node = shutil.which('node')
        require(self.node, 'Node.js missing')
        self.env = {k: v for k, v in os.environ.items() if k.upper() not in {
            'NODE_OPTIONS', 'NODE_PATH', 'CATALOG', 'LEVELS', 'LEVEL_BUDGET', 'KIT_HASH', 'ATTEMPT'}}
        self.entries = []
        self.started = time.monotonic()
        self.metadata = {
            'startedUTC': now(), 'suite': suite, 'run': tag, 'zip': str(archive), 'sha256': sha,
            'qaLock': LOCK_SHA, 'referenceFiles': INPUTS_MANIFEST,
            'node': self.node, 'python': sys.version,
            'platform': platform.platform(), 'fixture': str(FIXTURE),
            'checks': {p.name: digest(p) for p in sorted(HERE.iterdir())
                       if p.suffix in {'.mjs', '.py'}},
        }
        write(self.out / 'start.json', self.metadata)
        self.manifest = unpack(archive, sha, self.root)
        self.metadata.update(contents=self.manifest['CONTENTS.sha256'],
                             files=len(self.manifest), package=read(self.root / 'package.json')['version'])
        self.metadata['nodeVersion'] = subprocess.check_output(
            [self.node, '-v'], cwd=self.root, env=self.env, text=True).strip()
        self.registry = read(BASE / 'runtime/contracts/registry.json')
        require(read(self.root / 'runtime/contracts/registry.json') == self.registry,
                'Candidate catalog differs from 29 frozen rc.24 descriptors')
        write(self.out / 'identity.json', self.metadata)
        self.steps = self.out / 'steps'
        self.steps.mkdir()

    def record(self, label, mode, info, verify):
        idx = len(self.entries) + 1
        require(all(e['id'] != label for e in self.entries), 'Duplicate test id ' + label)
        row = {'id': label, 'mode': mode, 'index': idx, 'ok': True}
        if mode == 'cli':
            row['expectedExit'] = info['expect']['exit']
            row['actualExit'] = info['exit']
        if 'ms' in info:
            row['ms'] = info['ms']
        try:
            verify()
        except (AssertionError, KeyError, TypeError, ValueError, IndexError, AttributeError) as err:
            row.update(ok=False, detail=f'{type(err).__name__}: {err}')
        filename = f'{idx:03d}-{label}.json'
        write(self.steps / filename, {**row, **info})
        row.update(path='steps/' + filename, sha256=digest(self.steps / filename))
        self.entries.append(row)
        if not row['ok'] or idx % 20 == 0:
            print(idx, label, 'ok' if row['ok'] else row['detail'], flush=True)
        return row

    def execute(self, args, stdin=None):
        before = snapshot(self.root)
        stamp = now()
        start = time.monotonic()
        proc = subprocess.run([self.node, *args], input=stdin, cwd=self.root, env=self.env,
                              capture_output=True, timeout=180)
        ms = round(1000 * (time.monotonic() - start), 2)
        after = snapshot(self.root)
        changes = {k: [before.get(k), after.get(k)] for k in sorted(set(before) | set(after))
                   if before.get(k) != after.get(k)}
        return {'startedUTC': stamp, 'ms': ms, 'root': str(self.root), 'args': args, 'exit': proc.returncode,
                'stdout': proc.stdout.decode('utf-8'), 'stderr': proc.stderr.decode('utf-8'),
                'before': hash_bytes(encode(before).encode()), 'after': hash_bytes(encode(after).encode()),
                'changes': changes}

    def cli(self, label, args, test=None, *, code=0, kind='json', stream=None, writes=None):
        result = self.execute(['tools/level.mjs', *args])
        result['expect'] = {'exit': code, 'stdout': kind, 'stderr': stream, 'writePattern': writes}
        out, err = result['stdout'], result['stderr']
        value = None

        def verify():
            nonlocal value
            changes = result['changes']
            if writes:
                require(changes and all(re.fullmatch(writes, k) and a is None and b is not None
                                        for k, (a, b) in changes.items()), 'Unexpected file delta')
            else:
                require(not changes, 'Read-only command wrote files')
            require(result['exit'] == code, f"exit {result['exit']}, expected {code}")
            if stream:
                require(re.search(stream, err), 'Unexpected stderr')
            else:
                require(not err.strip(), 'Unexpected stderr')
            if kind == 'json':
                value = json.loads(out)
            elif kind == 'error':
                require(not out.strip(), 'Unexpected stdout')
                value = err
            elif kind == 'validation':
                require(out.strip() == f'{args[1]} OK {args[2]}', 'Wrong validation response')
                value = out
            else:
                raise ValueError('Unknown stdout contract')
            if test:
                test(value)

        row = self.record(label, 'cli', result, verify)
        if result['changes'] and (not writes or not all(
                re.fullmatch(writes, k) and a is None and b is not None
                for k, (a, b) in result['changes'].items())):
            raise RuntimeError('Unexpected write. Retained attempt ' + label)
        return row, value

    def batch(self, requests):
        payload = [{'fn': fn, 'args': args} for _, fn, args, _ in requests]
        result = self.execute([str(HERE / 'functions.mjs')], encode(payload).encode())
        write(self.out / 'functions.json', {'calls': payload, **result})
        require(result['exit'] == 0 and not result['stderr'] and not result['changes'],
                'Function bridge failed. See functions.json')
        objects = json.loads(result['stdout'])
        require(len(objects) == len(requests), 'Missing function responses')
        for (name, fn, args, test), actual in zip(requests, objects, strict=True):
            self.record('fn-' + name, 'function', {'fn': fn, 'args': args, **actual},
                        lambda: test(actual))

    def prepare(self):
        row, report = self.cli('preflight', ['doctor', '--static'], writes=r'\.author-check(?:/.*)?',
                               stream='记录', test=lambda d: require(
                                   d['browserVersion'] == '未启动' and d['audit']['models'] == 499
                                   and d['usage']['levels'] == [] and len(d['kitHash']) == 64,
                                   'Unexpected static preflight'))
        require(row['ok'], 'Static preflight failed')
        self.metadata.update(kitHash=report['kitHash'])
        row, projects = self.cli('empty', ['list'], writes='projects')
        require(row['ok'] and projects == [], 'Nonempty installation')
        self.work = None

    def attach_fixture(self):
        require(self.work is None, 'Repeated fixture attach')
        self.work = project_fixture(self.root)

    def finish(self):
        verify_tree(self.root, self.manifest)
        expectations()
        counts = Counter(f"{x['mode']}-{'pass' if x['ok'] else 'fail'}" for x in self.entries)
        queries = [e for e in self.entries if e['id'].startswith('q-') and e['mode'] == 'cli']
        labels = Counter()
        for e in self.entries:
            if e['mode'] == 'cli':
                kind = 'reject' if e['expectedExit'] else 'accept'
                labels[kind + ('-matched' if e['ok'] else '-failed')] += 1
        by_source = {}
        for item in queries:
            source = self.lock['terms'][int(item['id'][2:]) - 1]['source']
            group = by_source.setdefault(source, {'executed': 0, 'matched': 0, 'failed': 0,
                                                  'expectedReject': 0})
            group['executed'] += 1
            group['matched' if item['ok'] else 'failed'] += 1
            group['expectedReject'] += int(item['expectedExit'] == 1)
        summary = {
            **self.metadata, 'finishedUTC': now(), 'seconds': round(time.monotonic() - self.started, 2),
            'countByLayer': counts, 'cliByExpectation': labels, 'queryBySource': by_source,
            'queryProcesses': len(queries),
            'querySeconds': round(sum(e['ms'] for e in queries) / 1000, 3),
            'firstQueryMs': queries[0]['ms'] if queries else None,
            'failed': [e['id'] for e in self.entries if not e['ok']],
            'scope': 'Private static engineering checks. No browser, device, player or trial.',
            'entries': self.entries,
        }
        write(self.out / 'summary.json', summary)
        print('summary.json', digest(self.out / 'summary.json'), flush=True)
        print(json.dumps({k: summary[k] for k in ('countByLayer', 'queryProcesses',
              'querySeconds', 'firstQueryMs', 'failed')}, ensure_ascii=True), flush=True)
        return 1 if summary['failed'] else 0

