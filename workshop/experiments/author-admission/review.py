"""Static portion of AU12–15. All changes live in an isolated copy of the old fixture."""
from contextlib import contextmanager
from functools import partial
import re

from catalog import mentions, same
from evidence import digest, encode, read, require, write

ATTEMPTS = r'projects/lens-probe/selfcheck/\d+-[A-Za-z0-9_-]+(?:/.*)?'
SECTIONS = {'data', 'framing', 'layout', 'visual', 'graphics', 'input', 'export'}
PENDING = r'pending|unknown|missing|blocked|unavailable|not.run|unverified|absent|未[检验测]|缺[少失]|未知|待[检确验]|无证据|受阻'
STALE = r'stale|mismatch|expired|invalidat|不匹配|过期|失效|已变|不一致|不再适用'
ATTEMPT = re.compile(r'^\d+-[A-Za-z0-9_-]+$')


@contextmanager
def isolated(run, path, label, replacement=None):
    """Retain exact bytes before and after a fault. Never touch the baseline or an old run."""
    held = run.out / 'injections' / label
    held.mkdir(parents=True)
    require(path.resolve().is_relative_to(run.work.resolve())
            and run.work.resolve().is_relative_to(run.out.resolve()), 'Unscoped fault injection')
    existed = path.exists()
    if existed:
        path.rename(held / 'held')
    try:
        if replacement is not None:
            blob = replacement if isinstance(replacement, bytes) else encode(replacement).encode('utf-8')
            with path.open('xb') as stream:
                stream.write(blob)
        write(held / 'source.json', {'target': path.relative_to(run.root).as_posix(),
                                    'temporary': digest(path) if replacement is not None else None,
                                    'existed': existed})
        yield
    finally:
        if path.exists():
            path.rename(held / 'injected')
        if existed:
            (held / 'held').rename(path)


def compare_coverage(delta, raw, left):
    same(len(raw), 2 if delta else 0)
    if not delta:
        require(left <= -1.25 + 1e-6, 'Missing left-edge warning')
        return
    same({x['source'] for x in raw}, {'colliders', '/objects/1'})
    for item in raw:
        same((item['id'], item['stage'], item['axes']), ('blue', 'initial', ['x']))
        # Recompute from the old object's centre and half-width, independent of the measured bounds.
        x_min = -0.85 - 0.8 / 2
        observed = item['bounds']['min'][0]
        require(abs(observed - x_min) <= 1e-6, 'Unexpected geometry')
        require(abs(left - x_min - delta) < 1e-10, 'Unexpected declared edge')
        require(abs(left - observed - delta) <= 1e-6, 'Wrong left-side excess')


def inputs(delta, data):
    same(data['issues'], [])
    require(data['pending'], 'Missing unverified input items')
    same(data['framing']['coverage']['checked'], 4)
    compare_coverage(delta, data['framing']['coverage']['outside'], data['framing']['min'][0])


def layout(delta, data):
    outside = [item for item in data['issues'] if item['code'] == 'framing-outside']
    if delta is None:
        same(len(outside), 4)
    else:
        compare_coverage(delta, [item['evidence'] for item in outside], data['camera']['framing']['min'][0])


def report(key, data):
    same(data['schemaVersion'], 2)
    same(data['key'], key)
    for group in ['failures', 'unattributed', 'unreadable']:
        require(isinstance(data[group], list), 'Missing ' + group)
    review = data['review']
    require(review['identity'] and review['next'], 'Missing identity or next action')
    require(isinstance(review['findings'], list), 'Missing findings')
    sections = review['sections']
    if isinstance(sections, list):
        sections = {s.get('id', s.get('domain', s.get('name'))): s for s in sections}
    require(SECTIONS <= sections.keys(), 'Incomplete sections')
    for domain in ('graphics', 'export'):
        mentions(encode(sections[domain]), PENDING)
        status = str(sections[domain].get('status', ''))
        require(status.lower() not in {'pass', 'ok', 'passed', 'verified', '通过'}, 'False visual pass')
    for failure in data['failures']:
        require(key in failure['args'], 'Failure belongs to another revision')
    return review, sections


def grouped(delta, data):
    review, sections = report('lens-probe@2', data)
    same(data['failures'], [])
    candidates = []
    for row in review['findings']:
        text = encode(row)
        if ('blue' in text and re.search('initial|初始', text)
                and re.search(r'framing|活动[区范]|取景', text)
                and not re.search(STALE, str(row.get('status', '')), re.I)):
            candidates.append(row)
    same(len(candidates), 1 if delta else 0)
    if not delta:
        return
    entry = candidates[0]
    detail = encode(entry)
    mentions(detail, r'["\s]x["\s]|X[轴向]', r'min|lower|负侧|下界|左界', r'"m"|米',
             'colliders', '/objects/1', r'selfcheck|inputs\.json|layout-result\.json')
    counts = [n for k, n in entry.items() if re.search('count|total|raw', k, re.I)
              and type(n) is int]
    collections = [x for x in entry.values() if isinstance(x, list) and len(x) >= 2]
    require(any(n >= 2 for n in counts) or collections, 'Original sources inaccessible')
    numbers = [float(v) for v in re.findall(r':\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)', detail)]
    require(any(abs(v - delta) <= 1e-6 for v in numbers), 'Missing or wrong excess')
    require(not re.search('必然裁切|已经裁切|无法通关|一定点不到', detail), 'Unsupported gameplay claim')
    mentions(encode(sections['framing']), r'review|warning|risk|复核|风险|待查|attention|outside')


def failures(expected, data):
    report('lens-probe@1', data)
    same([(row['attempt'], row['op']) for row in data['failures']],
         [(row['attempt'], row['op']) for row in expected])
    for row in data['failures']:
        mentions(encode(row), r'E_FRAMING', r'/scene/framing')


def attempt(run, tag, args, test=None, *, fails=False):
    before = set((run.work / 'selfcheck').iterdir())
    row, value = run.cli(tag, args, test, code=int(fails), kind='error' if fails else 'json',
                         stream='E_FRAMING' if fails else '记录', writes=ATTEMPTS)
    added = set((run.work / 'selfcheck').iterdir()) - before
    if not row['ok'] and not added:
        return value
    require(len(added) == 1, 'Unexpected number of command attempts')
    directory = added.pop()
    require(ATTEMPT.fullmatch(directory.name), 'Bad attempt id')
    record = read(directory / 'result.json')
    require(record['exitCode'] == read(run.out / row['path'])['exit'], 'Attempt exit differs from CLI')
    require(read(directory / 'command.json')['op'] == args[0], 'Incorrect attempt attribution')
    return value

def stale(key, domain, value):
    review, sections = report(key, value)
    text = encode({'section': sections[domain], 'identity': review['identity'],
                   'findings': review['findings']})
    mentions(text, STALE + '|' + PENDING)
    for row in review['findings']:
        if row.get('id') == 'blue' and re.search('framing|活动区', encode(row)):
            require(re.search(STALE, encode(row), re.I), 'Old framing finding labelled current')


def review(run):
    key1, key2 = 'lens-probe@1', 'lens-probe@2'
    revision = run.work / 'data/levels/lens-probe'
    path = revision / '2/level.json'
    source = read(path)

    def check(tag, key, test):
        return attempt(run, 'review-' + tag, ['diagnose', key, '--review'], test)

    for rev in (1, 2):
        p = revision / f'{rev}/level.json'
        run.cli(f'geometry-source-{rev}', ['validate', 'Level', p.relative_to(run.root).as_posix()],
                kind='validation')
    for op in ('draft', 'inputs'):
        attempt(run, 'tiny-' + op, [op, key1], lambda s: mentions(
            s, r'/scene/framing', r'深度|裁剪|depth|clip'), fails=True)
    attempt(run, 'tiny-layout', ['layout', key1], partial(layout, None))

    def first(data):
        same(data['key'], key1)
        same([r['op'] for r in data['failures']], ['draft', 'inputs'])
        for failure in data['failures']:
            mentions(failure['symptom'], r'E_FRAMING', r'/scene/framing')

    old = attempt(run, 'legacy-first-failures', ['diagnose', key1], first)
    require(old and len(old.get('failures', [])) == 2, 'No usable historical pair')
    initial = old['failures']
    check('tiny', key1, partial(failures, initial))
    attempt(run, 'left-draft', ['draft', key2], lambda d: require(d['draft'], 'Draft unexpectedly blocked'))
    attempt(run, 'left-inputs', ['inputs', key2], partial(inputs, 0.95))
    attempt(run, 'left-layout', ['layout', key2], partial(layout, 0.95))
    attempt(run, 'legacy-no-failures', ['diagnose', key2], lambda d: same(d['failures'], []))
    check('left', key2, partial(grouped, 0.95))
    records = []
    for command in (run.work / 'selfcheck').glob('*/command.json'):
        metadata = read(command)
        if metadata.get('op') == 'draft' and metadata.get('args') == [key2]:
            records.append(command)
    same(len(records), 1)
    history = records[0].with_name('result.json')
    foreign = {**read(history), 'kitHash': '0' * 64}
    with isolated(run, history, 'other-kit', foreign):
        def foreign_report(data):
            review, sections = report(key2, data)
            mentions(encode([sections['data'], review['findings'], data['unreadable']]),
                     STALE + r'|损坏|未匹配|来源不明|版本|工具摘要|incompatible|foreign')
        check('foreign-attempt', key2, foreign_report)
    check('restored-foreign', key2, partial(grouped, 0.95))
    # All stale probes precede any replacement input or layout evidence.
    for tag, replacement in [('source', {'title': '隔离对照'}), ('preset', {'framing': {
            **source['scene']['framing'], 'profile': 'mild@1'}})]:
        variant = {**source, 'scene': {**source['scene'], **replacement}}
        with isolated(run, path, tag, variant):
            check('stale-' + tag, key2, partial(stale, key2, 'framing'))
        check('restored-' + tag, key2, partial(grouped, 0.95))

    with isolated(run, run.work / 'selfcheck/layout-plan.json', 'plan',
                  {'constraints': [{'type': 'ground', 'id': 'blue', 'height': 0}]}):
        def plan(data):
            _, sections = report(key2, data)
            mentions(encode(sections['layout']) + encode(data['review']['identity']), STALE + '|' + PENDING)
        check('plan', key2, plan)
    with isolated(run, run.work / 'budget.json', 'budget-changed', {'level': 100000000}):
        check('budget-changed', key2, partial(stale, key2, 'data'))

    for name, target, body in [('missing-source', revision / '1/level.json', None),
                               ('missing-revision', revision / '1', None),
                               ('broken-budget', run.work / 'budget.json', b'{"level":')]:
        with isolated(run, target, name, body):
            def broken(data):
                failures(initial, data)
                mentions(encode(data['review']['sections']) + encode(data['review']['identity']),
                         r'unknown|blocked|invalid|missing|error|受阻|未知|缺|损坏|不可|错误')
            check(name, key1, broken)
        check('restored-' + name, key1, partial(failures, initial))

    target = run.work / 'selfcheck' / initial[1]['attempt']
    for name, filename, content, field in [
            ('broken-history', 'result.json', b'{"exitCode":', 'unreadable'),
            ('missing-command', 'command.json', None, 'unattributed')]:
        with isolated(run, target / filename, name, content):
            def damaged(data):
                failures(initial[:1], data)
                require(initial[1]['attempt'] in encode(data[field]), 'Lost damaged attempt')
            check(name, key1, damaged)
        check('restored-' + name, key1, partial(failures, initial))
    with isolated(run, target / 'result.json', 'interrupted'):
        def interrupted(data):
            failures(initial[:1], data)
            require(initial[1]['attempt'] in encode([data['unreadable'], data['unattributed'],
                                                      data['review']['findings']]), 'Lost interruption')
        check('interrupted', key1, interrupted)
    check('restored-interrupted', key1, partial(failures, initial))
    for name, invalid in [('implicit', 'lens-probe'), ('escape', '../lens-probe@1')]:
        run.cli('invalid-review-' + name, ['diagnose', invalid, '--review'],
                kind='error', code=1, stream=r'E_(?:ARGS|KEY|PATH)|修订|安全|编号')

    for name, edge, delta in [('normal', -2, 0), ('epsilon-low', -1.25 + 0.5e-6, 0),
                              ('epsilon-high', -1.25 + 2e-6, 2e-6)]:
        variant = read(path)
        variant['scene']['framing']['min'][0] = edge
        with isolated(run, path, name, variant):
            attempt(run, name + '-draft', ['draft', key2], lambda d: require(d['draft'], 'Draft blocked'))
            attempt(run, name + '-inputs', ['inputs', key2], partial(inputs, delta))
            attempt(run, name + '-layout', ['layout', key2], partial(layout, delta))
            check(name, key2, partial(grouped, delta))
    attempt(run, 'restored-inputs', ['inputs', key2], partial(inputs, 0.95))
    attempt(run, 'restored-layout', ['layout', key2], partial(layout, 0.95))
    check('restored-left', key2, partial(grouped, 0.95))
    attempt(run, 'legacy-still-preserved', ['diagnose', key1],
            lambda d: same(d['failures'], initial))

