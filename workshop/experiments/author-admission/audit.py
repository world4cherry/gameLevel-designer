"""Replay evidence integrity and score arithmetic. Never runs the package or trusts the aggregate alone."""
from collections import Counter
from pathlib import Path
import json
import re
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from evidence import CACHE, LOCK_SHA, digest, encode, expectations, read, require


def verify(tag, sha):
    require(re.fullmatch('[a-z0-9][a-z0-9-]{0,30}', tag), 'Bad run id')
    base = CACHE / 'ad-qa-runs' / tag
    path = base / 'summary.json'
    require(digest(path) == sha, 'Wrong summary digest')
    index = read(path)
    pinned = expectations()
    require(index['run'] == tag and index['qaLock'] == LOCK_SHA, 'Wrong run or private lock')
    identity = read(base / 'identity.json')
    for key, value in identity.items():
        require(index[key] == value, 'Wrong identity field ' + key)
    seen, files, failures, cli, functions, query_ms = set(), set(), [], [], [], {}
    for i, entry in enumerate(index['entries'], 1):
        label = entry['id']
        expected_file = f'steps/{i:03d}-{label}.json'
        require(re.fullmatch(r'[A-Za-z0-9-]+', label) and label not in seen, 'Duplicate or unsafe id')
        seen.add(label)
        require(entry['index'] == i and entry['path'] == expected_file, 'Bad trace order')
        files.add(expected_file)
        source = base / expected_file
        require(digest(source) == entry['sha256'], 'Wrong trace digest ' + label)
        actual = read(source)
        for key, value in entry.items():
            if key not in ('path', 'sha256'):
                require(actual[key] == value, 'Trace mismatch ' + label)
        if not actual['ok']:
            failures.append(label)
        if actual['mode'] == 'function':
            functions.append(actual)
            continue
        require(actual['mode'] == 'cli', 'Unknown layer')
        cli.append(actual)
        argv = actual['args']
        require(argv[0] == 'tools/level.mjs' and argv[1] in {
            'doctor', 'list', 'author', 'capabilities', 'validate', 'draft', 'compose',
            'inputs', 'layout', 'diagnose', 'transfer'}, 'Unexpected command')
        if argv[1] == 'doctor':
            require(argv[2:] == ['--static'], 'Unexpected browser operation')
        if actual['ok']:
            require(actual['exit'] == actual['expect']['exit'], 'Incorrect acceptance ' + label)
            if not actual['expect']['writePattern']:
                require(not actual['changes'] and actual['before'] == actual['after'], 'Unexpected writes')
            if actual['expect']['stdout'] == 'json':
                json.loads(actual['stdout'])
        if label.startswith('q-'):
            n = int(label[2:])
            query = pinned['terms'][n - 1]
            require(argv[1:] == ['author', 'search', query['category'], query['term']], 'Wrong query')
            query_ms[n] = actual['ms']
    if index['suite'] in ('catalog', 'all'):
        require(set(query_ms) == set(range(1, 60)), 'Wrong query denominator')
        require(sum(row['id'].startswith('exact-') for row in cli) == 29, 'Missing exact lookup')
        require(sum(row['id'].startswith('fn-q-') for row in functions) == 59, 'Missing query function')
        batch = read(base / 'functions.json')
        rows = json.loads(batch['stdout'])
        for fn, call, result in zip(functions, batch['calls'], rows, strict=True):
            require(call['fn'] == fn['fn'] and call['args'] == fn['args'], 'Function call changed')
            require(all(fn[k] == v for k, v in result.items()), 'Function output changed')
    on_disk = {p.relative_to(base).as_posix() for p in (base / 'steps').iterdir()}
    require(on_disk == files and not (base / 'interrupted.json').exists(), 'Mixed evidence')
    require(query_ms.get(1) == index['firstQueryMs'], 'First query cost mismatch')
    require(round(sum(query_ms.values()) / 1000, 3) == index['querySeconds'], 'Query cost mismatch')
    require(index['failed'] == failures, 'Lost first failure or changed failure list')
    totals = Counter(f"{r['mode']}-{'pass' if r['ok'] else 'fail'}" for r in cli + functions)
    require(totals == index['countByLayer'], 'Wrong totals')
    return {'run': tag, 'package': index['package'], 'layers': dict(totals),
            'executedCLI': len(cli), 'expectedRejections': sum(r['expectedExit'] == 1 for r in cli),
            'queries': len(query_ms), 'failed': failures,
            'scope': 'Evidence arithmetic and file consistency only'}


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('python -I -B audit.py <run-id> <trusted-summary-sha256>')
    print(encode(verify(*sys.argv[1:])))

