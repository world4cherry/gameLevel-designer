"""AU23. Independent wire reconstruction, staged corruption and real local readback."""
from contextlib import ExitStack, contextmanager
from copy import deepcopy
from pathlib import Path
import json
import re

from catalog import mentions, same
from evidence import digest, hash_bytes, read, require, unpack, verify_tree, write
from review import isolated

ID = 'lens-probe'
KEY = ID + '@2'
BASE = 'data/levels/' + ID + '/2/'
SOURCES = [BASE + p + '.json' for p in ('level', 'solution', 'acceptance')]
OPTIONAL = [BASE + 'layout.json', 'budget.json', 'selfcheck/layout-plan.json',
            *[f'selfcheck/{KEY}.{name}.json' for name in ('visual', 'input', 'fit')]]
LIMIT = 64 * 1024 * 1024


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()


def wire(obj):
    return compact(obj) + b'\n'


def expected_tasks(sources, prefix=BASE):
    solution = json.loads(sources[prefix + 'solution.json'])
    acceptance = json.loads(sources[prefix + 'acceptance.json'])
    result = []
    for mode, viewport in [('mouse', '1280x720'), ('touch', '390x844')]:
        for task in [*acceptance['cases'], solution]:
            is_solution = task is solution
            result.append({
                'mode': mode, 'viewport': viewport, 'kind': 'solution' if is_solution else 'author',
                'caseId': 'solve' if is_solution else task['id'], 'sha256': hash_bytes(compact(task)),
                'steps': len(task['steps']), 'durationMs': sum(s['durationMs'] for s in task['steps']),
                'observeMs': 0 if is_solution else task['observeMs'],
            })
    return result


def file_rows(sources):
    return [dict(name=k, bytes=len(data.encode()), sha256=hash_bytes(data.encode()))
            for k, data in sources.items()]


def check_packet(run, packet, summary, allowed):
    payload = read(packet)
    same(list(payload), ['manifest', 'sources'])
    m, sources = payload['manifest'], payload['sources']
    same(list(sources), allowed)
    same({'sha256': digest(packet), **m}, summary)
    same(wire(payload), packet.read_bytes())
    same(m['schemaVersion'], 1)
    same((m['id'], m['key'], m['revision'], m['seed']), (ID, KEY, 2, 42))
    same(m['kit'], dict(version=run.metadata['package'], digest=run.metadata['kitHash'],
                        contents=run.metadata['contents'], players=read(run.root / 'runtime/kit.json')['players']))
    for name, value in sources.items():
        same((run.work / name).read_bytes(), value.encode('utf-8'))
    same(m['files'], file_rows(sources))
    same(m['tasks'], expected_tasks(sources))
    same(m['viewports'], ['1280x720', '390x844', '360x800', '430x932'])
    same(m['pending'], ['doctor', 'layout', 'preview', 'cover', 'check', 'visual', 'views',
                        'human-review', 'real-device', 'approval', 'export'])


def create(run, label, inbox, allowed):
    target = inbox / (label + '.json')
    require(not target.exists(), 'Occupied destination')
    row, summary = run.cli('send-' + label, ['transfer', 'create', KEY, str(target)],
                           lambda d: check_packet(run, target, d, allowed))
    require(row['ok'], 'Cannot use unverified transfer ' + label)
    return target, summary


def verify(run, label, path, expected, *, op='verify', code=None, pin=None, detail=None):
    sha = digest(path)
    args = ['transfer', op, str(path), pin if pin is not None else sha]
    if code:
        test = (lambda s: mentions(s, detail)) if detail else None
        row, _ = run.cli(label, args, test, kind='error', code=1, stream='^' + code + r'\b')
    else:
        row, _ = run.cli(label, args, lambda s: same(s, expected),
                         writes=r'projects(?:/lens-probe(?:/.*)?)?' if op == 'receive' else None)
    same(digest(path), sha)
    return row


def reject_packet(run, path, original, summary, label, edit, code, detail=None, old_pin=False):
    """Replace exactly one input on the same path, keep the bad bytes, restore, verify again."""
    data = deepcopy(original)
    edit(data)
    with isolated_packet(run, path, label, wire(data)):
        verify(run, 'reject-' + label, path, summary, code=code, detail=detail,
               pin=summary['sha256'] if old_pin else None)
    verify(run, 'restore-' + label, path, summary)


def bad_source(payload, name, change):
    payload['sources'][name] = compact(change(json.loads(payload['sources'][name]))).decode()
    payload['manifest']['files'] = file_rows(payload['sources'])


def negative_cases(run, path, summary):
    original = read(path)
    for name in SOURCES:
        reject_packet(run, path, original, summary, 'missing-' + Path(name).stem,
                      lambda p: p['sources'].pop(name), 'E_MISSING', re.escape(Path(name).name))
    for tag, filename in [('script', 'selfcheck/setup.js'), ('generated', BASE + 'resources.json'),
                          ('escape', '../outside.json'), ('wrong-revision', 'selfcheck/lens-probe@9.fit.json'),
                          ('design', 'selfcheck/design.json'), ('choose', 'selfcheck/choose.json'),
                          ('evidence', 'evidence/past.json'), ('asset', 'data/models/extra.glb')]:
        reject_packet(run, path, original, summary, tag,
                      lambda p: p['sources'].update({filename: '{}'}), 'E_SCOPE')
    reject_packet(run, path, original, summary, 'wrong-seed',
                  lambda p: bad_source(p, SOURCES[1], lambda s: {**s, 'seed': 43}), 'E_IDENTITY', '种子')
    reject_packet(run, path, original, summary, 'wrong-kit',
                  lambda p: p['manifest']['kit'].update(version='wrong'), 'E_VERSION')
    reject_packet(run, path, original, summary, 'wrong-contents',
                  lambda p: p['manifest']['kit'].update(contents='0' * 64), 'E_VERSION')
    reject_packet(run, path, original, summary, 'swapped-task',
                  lambda p: p['manifest']['tasks'].reverse(), 'E_MANIFEST')
    reject_packet(run, path, original, summary, 'wrong-digest',
                  lambda p: p['manifest']['tasks'].reverse(), 'E_HASH', old_pin=True)
    reject_packet(run, path, original, summary, 'inherited-result',
                  lambda p: p['manifest'].update(verified=True), 'E_MANIFEST')
    reject_packet(run, path, original, summary, 'missing-art',
                  lambda p: p['sources'].update({OPTIONAL[0]: '{}'}), 'E_LAYOUT')
    reject_packet(run, path, original, summary, 'missing-layout',
                  lambda p: bad_source(p, SOURCES[0], lambda l: {
                      **l, 'scene': {**l['scene'], 'art': 'art@1'}}), 'E_LAYOUT')
    with isolated_packet(run, path, 'truncated', b'{"manifest":'):
        verify(run, 'reject-truncated', path, summary, code='E_JSON')
    verify(run, 'restore-truncated', path, summary)
    verify(run, 'reject-unpinned', path, summary, code='E_PIN', pin='wrong')
    verify(run, 'restore-unpinned', path, summary)
    verify(run, 'reject-existing', path, summary, op='receive', code='E_EXISTS', detail='同名')
    verify(run, 'restore-existing', path, summary)
    run.cli('reject-outside-writes', ['transfer', 'create', KEY, 'projects/forbidden.json'],
            kind='error', code=1, stream=r'^E_PATH\b')
    run.cli('reject-existing-file', ['transfer', 'create', KEY, str(path)],
            kind='error', code=1, stream=r'^E_EXISTS\b')
    same(summary['sha256'], digest(path))

@contextmanager
def isolated_packet(run, path, label, blob):
    retained = run.out / 'packet-faults' / label
    retained.mkdir(parents=True)
    require(path.parent == run.out / 'inbox' and path.resolve().is_relative_to(run.out.resolve()),
            'Out-of-scope packet fault')
    path.rename(retained / 'held')
    try:
        with path.open('xb') as stream:
            stream.write(blob)
        yield
    finally:
        if path.exists():
            path.rename(retained / 'invalid.json')
        (retained / 'held').rename(path)


def optional_sources(run):
    level = read(run.work / SOURCES[0])
    level['scene']['art'] = 'art@1'
    # Keep both interactive bodies, size, palette and orientation from the old probe.
    # Additional layout data exists solely to exercise the fixed transfer whitelist.
    layout = dict(schemaVersion=1, title=level['scene']['title'], task=level['scene']['task'],
                  credit='QA', palette=dict(sky='#E9F1FC', base='#E6D9A5', accent='#2981EA'),
                  navigation=[dict(label=ID, revision=2)], placements=[],
                  models=[dict(bind=obj['id'], parts=[dict(shape='box', at=[0, 0, 0],
                                                           size=obj['size'], color=obj['color'])])
                          for obj in level['objects']])
    visual = dict(schemaVersion=1, id=ID, revision=2, stage='graybox', samples=[], instances=[])
    fit = dict(category='玩具熊', style='cozy', size=[0.22, 0.32, 0.225], space=[0.3, 0.4, 0.3],
               maxBytes=400000, maxTriangles=50000, tolerance=0.1, yaw=90)
    return {SOURCES[0]: level, OPTIONAL[0]: layout, OPTIONAL[1]: {},
            OPTIONAL[2]: {'constraints': []}, OPTIONAL[3]: visual, OPTIONAL[5]: fit}


def padding_size(packet, target):
    """For this canonical wire format the only remaining variable is decimal byte count width."""
    small = deepcopy(packet)
    small['sources'] = {k: v for k, v in small['sources'].items() if k in SOURCES}
    small['sources']['budget.json'] = '{}'
    small['sources'][OPTIONAL[4]] = packet['sources'][OPTIONAL[4]]
    small['manifest']['files'] = file_rows(small['sources'])
    count = target - len(wire(small))
    for _ in range(4):
        small['manifest']['files'][3]['bytes'] = 2 + count
        count = target - len(wire(small))
    require(count > 0 and small['manifest']['files'][3]['bytes'] == 2 + count, 'Padding calculation')
    return count


def boundary(run, inbox, first):
    # Whitespace is part of the UTF-8 source string, not stray bytes after the packet or extra fields.
    count = padding_size(read(first), LIMIT)
    slot = run.work / 'budget.json'
    with isolated(run, slot, 'limit', b'{}' + b' ' * count):
        path, summary = create(run, 'limit', inbox, [*SOURCES, OPTIONAL[1], OPTIONAL[4]])
        same(path.stat().st_size, LIMIT)
        verify(run, 'accept-limit', path, summary)
    with isolated(run, slot, 'limit-plus', b'{}' + b' ' * (count + 1)):
        blocked = inbox / 'too-large.json'
        run.cli('reject-send-over', ['transfer', 'create', KEY, str(blocked)],
                kind='error', code=1, stream=r'^E_SIZE\b')
        require(not blocked.exists(), 'Failed create wrote a packet')
        excess = read(path)
        excess['sources']['budget.json'] += ' '
        excess['manifest']['files'] = file_rows(excess['sources'])
        require(len(wire(excess)) == LIMIT + 1, 'Incorrect upper boundary')
        with isolated_packet(run, path, 'over', wire(excess)):
            verify(run, 'reject-read-over', path, summary, code='E_SIZE')
        verify(run, 'restore-read-over', path, summary)
    return path


def second_root(run, path, summary):
    sender = run.root
    destination = run.out / '接收 复建'
    manifest = unpack(Path(run.metadata['zip']), run.metadata['sha256'], destination)
    same(manifest, run.manifest)
    run.root = destination
    try:
        row, _ = run.cli('receiver-preflight', ['doctor', '--static'],
                         lambda d: same(d['kitHash'], run.metadata['kitHash']),
                         stream='记录', writes=r'\.author-check(?:/.*)?')
        require(row['ok'], 'Receiver static preflight failed')
        verify(run, 'receiver-verify', path, summary)
        require(not (destination / 'projects').exists(), 'verify created projects')
        verify(run, 'receiver-import', path, summary, op='receive')
        received = destination / 'projects' / ID
        same(read(received / 'selfcheck/transfer.json'), summary)
        for item in summary['files']:
            same(digest(received / item['name']), item['sha256'])
        require(not list((received / 'evidence').iterdir()), 'Inherited graphics evidence')
        require(not (received / 'selfcheck/design.json').exists(), 'Inherited private design')
        require(not (received / 'selfcheck/choose.json').exists(), 'Inherited selection history')
        for step in (received / 'selfcheck').glob('*/command.json'):
            require(read(step)['op'] in {'compose', 'draft', 'layout', 'fit'}, 'Unexpected received attempt')
        verify(run, 'receiver-reject-existing', path, summary, op='receive', code='E_EXISTS')
        run.cli('receiver-list', ['list'], lambda rows: same(rows, [dict(id=ID, revisions=[2])]))
        verify_tree(destination, manifest)
    finally:
        run.root = sender


def transfer(run):
    inbox = run.out / 'inbox'
    inbox.mkdir()
    normal = [*SOURCES, OPTIONAL[4]]
    first, summary = create(run, 'ordinary', inbox, normal)
    verify(run, 'ordinary-verify', first, summary)
    with isolated(run, run.work / 'selfcheck/design.json', 'exclude-design', {'description': '内部说明'}):
        _, added = create(run, 'plus-design', inbox, normal)
        same(added['sha256'], summary['sha256'])
        with isolated(run, run.work / 'selfcheck/choose.json', 'exclude-selection', {'history': []}):
            _, selected = create(run, 'plus-selection', inbox, normal)
            same(selected['sha256'], summary['sha256'])
    negative_cases(run, first, summary)
    with ExitStack() as changes:
        for idx, (name, data) in enumerate(optional_sources(run).items()):
            changes.enter_context(isolated(run, run.work / name, f'whitelist-{idx}', data))
        full, report = create(run, 'whitelist', inbox, SOURCES + OPTIONAL)
        verify(run, 'complete-whitelist', full, report)
    second_root(run, full, report)
    boundary(run, inbox, first)
    recovered, restored = create(run, 'recovered', inbox, normal)
    same(restored, summary)
    same(digest(first), digest(recovered))
    verify(run, 'restored-original', first, summary)
    write(run.out / 'transfers.json', {p.name: dict(bytes=p.stat().st_size, sha256=digest(p))
                                      for p in sorted(inbox.glob('*.json'))})

