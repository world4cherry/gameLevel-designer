"""Compatibility supplement. Stage-one results stay immutable, including all mismatches."""
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from catalog import mentions, same
from evidence import BASE, CACHE, LOCK, digest, hash_bytes, now, read, require, write
from review import grouped, inputs, layout

COMPAT = LOCK.parent / 'compatibility'
REFERENCES = ['usage-unknown-category', 'usage-missing-category', 'usage-blank']
OLD = '8f13e322437c70669dd2655a3b56092f3368dd548273002a7d85caab1cc35f1f'
SUPPLEMENT = '7586c6115e41a08a490c94853b417f7a4c96961d5cb401200b7bf39cced4b23b'


def compatibility(index, args, current, registry):
    old = read(COMPAT / f'rc25-{index + 1}.json')
    require(current['before'] == current['after'] and not current['changes'], 'Candidate wrote data')
    same(old['before'], old['after'])
    same(old['args'], args)
    same(current['args'], old['args'])
    same((old['exit'], current['exit'], old['stderr'], current['stderr']), (0, 0, '', ''))
    original, actual = json.loads(old['stdout']), json.loads(current['stdout'])
    required = {'category', 'term', 'results', 'categories', 'check', 'reason', 'fieldHints', 'related', 'next'}
    if index < 2:
        required.add('status')
    same(set(actual), required)
    same(actual['categories'], list(dict.fromkeys(row['category'] for row in registry)))
    for key in ('categories', 'category', 'term'):
        same(actual[key], original[key])
    same(actual['category'], args[3])
    same(actual['term'], args[4] if len(args) > 4 else '')
    same(actual['fieldHints'], [])
    same(actual['related'], [])
    mentions(actual['check'], r'author refs', r'输入|自检')
    mentions(actual['next'], r'node tools/level\.mjs author search', r'author list')
    if index < 2:
        same(actual['results'], original['results'])
        same(actual['results'], [])
        same(actual['status'], '缺失')
        mentions(actual['reason'], '本次', '未命中', '未知类别' if index == 0 else '漏写')
        mentions(actual['next'], r'author search "\*" 取景')
    else:
        scenes = [row for row in registry if row['category'] == 'scene']
        same(len(scenes), 2)
        for descriptor, previous, item in zip(scenes, original['results'], actual['results'], strict=True):
            same(set(item), set(descriptor) | {'ref', 'via', 'installation', 'status', 'constraints', 'inspect'})
            for key in descriptor:
                same(previous[key], descriptor[key])
                same(item[key], descriptor[key])
            for key in ('ref', 'via', 'installation', 'status', 'inspect'):
                same(item[key], previous[key])
            same(item['via'], ['category'])
            same(item['ref'], descriptor['id'] + '@1')
            same(item['inspect'], 'author inspect ' + item['ref'])
            same(item['status'], '需验证')
            same(item['installation'], '已装配')
            mentions(item['constraints'], r'camera', r'framing', '固定', r'orbit')
        mentions(actual['reason'], r'未提供|空白|无有效', r'无过滤|列举', 'category')
        mentions(actual['next'], r'author list scene', 'author search scene 取景')


def trace_file(step, project, relative):
    require(re.fullmatch(r'selfcheck/\d+-[\w-]+/review-static\.json', relative),
            'Unsafe or unexpected review evidence')
    source = project / relative
    require(source.resolve().is_relative_to(project.resolve()), 'Invalid trace path')
    same(step['changes']['projects/lens-probe/' + relative], [None, digest(source)])
    return read(source)


def check_current(case, step, root, baseline):
    data = json.loads(step['stdout'])
    same((step['exit'], data['schemaVersion'], data['key']), (0, 2, 'lens-probe@2'))
    require(re.search('记录', step['stderr']), 'No attempt hint')
    project = root / '作者 实包/projects/lens-probe'
    review = data['review']
    identity = review['identity']
    before = baseline['identity']
    same(identity['source'], 'data/levels/lens-probe/2/')
    same(identity['toolHash'], before['toolHash'])
    same(identity['players'], before['players'])
    same(identity['seed'], 42)
    same(identity['capture'], None)
    same(review['sections']['graphics']['status'], 'missing')
    same(review['sections']['input']['replay']['status'], 'missing')
    same(review['sections']['export']['status'], 'unknown')
    require(review['staticEvidence'] != baseline['staticEvidence'], 'Reused old static trace')
    raw = trace_file(step, project, review['staticEvidence'])
    same(raw['key'], identity['key'])
    source = project / identity['source'] / 'level.json'
    if case in ('source', 'preset'):
        source = root / 'injections' / case / 'injected'
        require(before['hash'] != identity['hash'], 'Unchanged source signature')
    else:
        same(identity['hash'], before['hash'])
    file = next(row for row in identity['files'] if row['name'] == 'level.json')
    same((file['sha256'], file['bytes']), (digest(source), source.stat().st_size))
    same(raw['layout']['level'], read(source))
    profile = read(source)['scene']['framing']['profile']
    same(raw['inputs']['framing']['profile'], profile)
    same(review['sections']['framing']['area']['profile'], profile)
    if case != 'plan':
        grouped(0.95, data)
    inputs(0.95, raw['inputs'])
    layout(0.95, raw['layout'])
    group = [r for r in review['findings'] if r.get('code') == 'framing-outside'
             and r.get('section') == 'framing' and r.get('source') == 'level']
    same(len(group), 1)
    item = group[0]
    same((item['id'], item['stage'], item['axis'], item['side'], item['unit'], item['count']),
         ('blue', 'initial', 'x', 'min', 'm', 2))
    require(abs(item['delta'] - 0.95) <= 1e-6 and item['limit'] == -0.3, 'Wrong active bound')
    for n, (source_row, ref) in enumerate(zip(raw['inputs']['framing']['coverage']['outside'],
                                                item['sources'], strict=True)):
        same(ref['path'], review['staticEvidence'] + '#/inputs/framing/coverage/outside/' + str(n))
        same(ref['source'], source_row['source'])
        same(ref['bounds'], source_row['bounds'])
        same(ref['measured'], source_row['bounds']['min'][0])
    history = [r for r in review['history'] if r['op'] in {'draft', 'layout', 'inputs'}]
    same([r['op'] for r in history], ['draft', 'inputs', 'layout'])
    for row in history:
        same(row['state'], 'success')
        stale = case == 'budget-changed' or (case == 'other-kit' and row['op'] == 'draft')
        same(row['association'], 'stale' if stale else 'historical')
        if case == 'other-kit' and row['op'] == 'draft':
            same(row['kitHash'], '0' * 64)
            same(row['kitHash'], read(root / 'injections/other-kit/injected')['kitHash'])
        else:
            same(row['kitHash'], before['kitHash'])
    if case == 'budget-changed':
        budget = root / 'injections/budget-changed/injected'
        same(identity['configs']['budget'], digest(budget))
        encoded = json.dumps(read(budget), separators=(',', ':'))
        same(identity['kitHash'], hash_bytes((before['toolHash'] + encoded).encode()))
        require(identity['kitHash'] != before['kitHash'], 'Old budget hash')
    else:
        same(identity['kitHash'], before['kitHash'])
    if case == 'plan':
        same(identity['configs']['layoutPlan'], digest(root / 'injections/plan/injected'))
        same(review['sections']['layout']['plan']['path'], review['staticEvidence'] + '#/plan')
        same(len(raw['plan']['steps']), 1)


def interrupted(step, root, first):
    data = json.loads(step['stdout'])
    same((step['exit'], data['schemaVersion'], data['key']), (0, 2, 'lens-probe@1'))
    require('记录' in step['stderr'], 'No attempt hint')
    same(data['failures'][0], first['failures'][0])
    same(len(data['failures']), 2)
    missing = data['failures'][1]
    same(missing['attempt'], first['failures'][1]['attempt'])
    same((missing['op'], missing['args']), ('inputs', ['lens-probe@1']))
    mentions(missing['symptom'], '中断|缺少退出记录')
    require('E_FRAMING' not in missing['symptom'], 'Reused removed result')
    history = data['review']['history']
    row, = [h for h in history if h['id'] == missing['attempt']]
    same(row['state'], 'interrupted')
    command = f"selfcheck/{row['id']}/command.json"
    same(row['path'], command)
    project = root / '作者 实包/projects/lens-probe'
    same(read(project / command)['args'], ['lens-probe@1'])
    fault = read(root / 'injections/interrupted/source.json')
    same(fault['target'], f"projects/lens-probe/selfcheck/{row['id']}/result.json")
    same(fault['temporary'], None)
    if missing['evidence'] != command:
        same(missing['evidence'], f"selfcheck/{row['id']}/result.json")
        return 'The legacy failure points to the absent result. The history links the surviving command.'
    return None


def replay(run_id, summary_sha, output):
    from audit import verify
    tally = verify(run_id, summary_sha)
    root = CACHE / 'ad-qa-runs' / run_id
    base = read(root / 'summary.json')
    require(base['suite'] == 'all', 'Use complete all-suite evidence')
    metadata = read(COMPAT / 'rc25-index.json')
    same(digest(COMPAT / 'rc25-index.json'), OLD)
    same(digest(COMPAT / 'supplement.json'), SUPPLEMENT)
    supplement = read(COMPAT / 'supplement.json')
    same(supplement['old'], OLD)
    same(supplement['original']['sha256'], digest(LOCK))
    same(supplement['original']['sourceHash'], digest(LOCK.parent / 'checks-v1/SHA256SUMS'))
    registry = read(BASE / 'runtime/contracts/registry.json')
    steps = {e['id']: read(root / e['path']) for e in base['entries']}
    checks = []
    for index, key in enumerate(REFERENCES):
        expected = supplement['queries'][index]
        old = COMPAT / metadata['records'][index]['name']
        same(digest(old), expected['old'])
        compatibility(index, expected['args'], steps[key], registry)
        checks.append(key)
    control = json.loads(steps['review-left']['stdout'])['review']
    for kind, label in [('other-kit', 'foreign-attempt'), ('source', 'stale-source'),
                        ('preset', 'stale-preset'), ('budget-changed', 'budget-changed'),
                        ('plan', 'plan')]:
        key = 'review-' + label
        check_current(kind, steps[key], root, control)
        checks.append(key)
    first = json.loads(steps['legacy-first-failures']['stdout'])
    warning = interrupted(steps['review-interrupted'], root, first)
    checks.append('review-interrupted')
    for label in ('review-restored-source', 'review-restored-preset', 'review-restored-foreign'):
        item = json.loads(steps[label]['stdout'])['review']
        same(item['identity'], control['identity'])
        require(item['staticEvidence'] != control['staticEvidence'], 'Recovery reused prior attempt')
        trace_file(steps[label], root / '作者 实包/projects/lens-probe', item['staticEvidence'])
    same(json.loads(steps['legacy-still-preserved']['stdout'])['failures'], first['failures'])
    result = {'evaluatedUTC': now(), 'run': run_id, 'summary': summary_sha,
              'supplement': SUPPLEMENT, 'sourceHashes': {
                  'audit.py': digest(Path(__file__).parent / 'audit.py'),
                  'reconcile.py': digest(Path(__file__))},
              'initial': tally, 'secondaryChecks': checks, 'legacyPathWarning': warning,
              'initialFailuresReconciled': [k for k in tally['failed'] if k in checks],
              'remaining': [k for k in tally['failed'] if k not in checks],
              'scope': 'Supplementary reading of original traces, no reruns or extra cases.'}
    directory = COMPAT / 'recalculations'
    require(re.fullmatch('[a-z0-9][a-z0-9-]{0,30}', output), 'Invalid evidence id')
    where = directory / (output + '.json')
    write(where, result)
    print(where.name, digest(where), 'remaining', result['remaining'], 'warning', warning)
    return 1 if result['remaining'] else 0


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit('python -I -B reconcile.py <run-id> <trusted-summary-sha256> <new-evidence-id>')
    sys.exit(replay(*sys.argv[1:]))

