"""Recompute rc.24 observations from read-only evidence. This does not execute that package."""
import sys
from collections import Counter
from pathlib import Path
from statistics import median

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from evidence import BASE, CACHE, LOCK, MAIN, digest, encode, expectations, now, read, require, write
from catalog import match_query, ref, same
from review import inputs, layout
from transfer import expected_tasks, file_rows, wire


def check():
    frozen = expectations()
    old = CACHE / 'lens-doc-review-1226'
    paths = {}
    registry = read(BASE / 'runtime/contracts/registry.json')
    lookup = {ref(item): item for item in registry}

    def take(path):
        paths[path.relative_to(MAIN).as_posix()] = digest(path)
        return read(path)

    audit = take(old / 'camera-doc-audit.json')
    same((audit['kit'], audit['sha256']), ('1.2.0-rc.24', frozen['zip']))
    files = sorted((old / 'runs').glob('*-author-search-*.json'))
    found = {}
    for path in files:
        row = take(path)
        same(row['args'][:2], ['author', 'search'])
        key = tuple(row['args'][2:])
        require(key not in found, 'Duplicate old search')
        found[key] = row
    public = [item for item in frozen['terms'] if item['source'] == 'AU06.34']
    same(set(found), {(q['category'], q['term']) for q in public})
    counts, costs, differences = Counter(), [], []
    for i, q in enumerate(public, 1):
        row = found[q['category'], q['term']]
        costs.append(row['elapsed'])
        if row['status'] != 0:
            same(row['status'], 1)
            require('E_CAPABILITY' in row['stderr'], 'Wrong baseline rejection')
            counts['reject'] += 1
        else:
            counts['hits' if row['out']['results'] else 'empty'] += 1
        try:
            match_query(q, lookup, row['out'] if row['status'] == 0 else row['stderr'])
        except (AssertionError, KeyError, ValueError) as err:
            differences.append({'key': f'q-{i:02}', 'firstDifference': str(err)})
    same(dict(counts), {'hits': 20, 'empty': 13, 'reject': 1})
    loc = CACHE / 'author-review-1226'
    inputs(0.95, take(loc / 'inputs2.json'))
    layout(0.95, take(loc / 'layout2.json'))
    layout(None, take(loc / 'layout.json'))
    same(take(loc / 'diagnose2.json')['failures'], [])
    tiny = take(loc / 'diagnose1.json')['failures']
    same([r['op'] for r in tiny], ['draft', 'inputs'])
    for r in tiny:
        require('E_FRAMING' in r['symptom'] and '/scene/framing' in r['symptom'], 'Wrong baseline failure')
    packet = old / 'inbox-oBe0jV/a.json'
    original = take(packet)
    same(digest(packet), audit['other'][0]['sha256'])
    same(wire(original), packet.read_bytes())
    same(file_rows(original['sources']), original['manifest']['files'])
    same(expected_tasks(original['sources'], 'data/levels/lens-probe/1/'), original['manifest']['tasks'])
    same(take(old / 'inbox-oBe0jV/b.json'), original)
    same(digest(old / 'inbox-oBe0jV/b.json'), digest(packet))
    return {'checkedUTC': now(), 'source': audit['kit'], 'zip': audit['sha256'],
            'scope': 'Recalculation of existing evidence only. No candidate tests.',
            'search': {'counts': dict(counts), 'processes': len(costs), 'firstMs': costs[0],
                       'totalMs': sum(costs), 'medianMs': median(costs), 'newCriteriaDifferences': differences},
            'geometry': {'tinyFailures': [r['op'] for r in tiny], 'leftOutsideSources': 2,
                         'leftExcessMetres': 0.95, 'leftLegacyFailures': 0},
            'transfer': {'digest': digest(packet), 'bytes': packet.stat().st_size,
                         'sources': len(original['sources']), 'tasks': len(original['manifest']['tasks'])},
            'records': paths}


if __name__ == '__main__':
    result = check()
    if sys.argv[1:] == ['--record']:
        out = LOCK.parent / 'rc24-readback.json'
        write(out, result)
        print('rc24-readback.json', digest(out))
    elif sys.argv[1:]:
        raise SystemExit('Optional --record writes once to the private lock directory')
    print(encode({k: result[k] for k in ('source', 'geometry', 'transfer')}))
    print(encode({k: v for k, v in result['search'].items() if k != 'newCriteriaDifferences'}))

