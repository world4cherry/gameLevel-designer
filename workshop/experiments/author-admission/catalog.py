"""AU05–08. No private terms are checked into the repository or copied into the kit."""
import re
from functools import partial

from evidence import encode, require

SCENES = {'studio@1', 'railway@1'}
FIELDS = {'parallel@1': 'orthographic', 'mild@1': 'perspective',
          'natural@1': 'perspective', 'art@1': None}


def ref(row):
    return f"{row['id']}@{row['version']}"


def mentions(text, *phrases):
    for pattern in phrases:
        require(re.search(pattern, text, re.I), 'Missing ' + pattern)


def field_hint(value, field):
    """Check all semantic evidence in the error response, never the input term alone."""
    text = value if isinstance(value, str) else encode(value)
    mentions(text, re.escape(field), r'studio@1', r'railway@1',
             r'(?:author (?:search|inspect|list)|capabilities scene)')
    if FIELDS[field]:
        mentions(text, r'scene[./]framing[./]profile', FIELDS[field], r'camera')
    else:
        mentions(text, r'scene[./]art', r'layout|布局')


def field_error(value, field):
    mentions(value, r'E_CAPABILITY')
    field_hint(value, field)


def same(actual, expected):
    require(actual == expected, 'Different array, descriptor, order, or value')


def function_value(test, response):
    require('value' in response and 'error' not in response, 'Function unexpectedly rejected')
    test(response['value'])


def function_error(test, response):
    require('error' in response and 'value' not in response, 'Function unexpectedly accepted')
    test(response['error'])


def related_refs(related, lookup):
    refs = set()
    for item in related:
        target = item if isinstance(item, str) else item['ref']
        require(target in lookup, 'Fake related reference ' + target)
        require(target not in refs, 'Duplicate related reference')
        if isinstance(item, dict):
            require(item.get('category', lookup[target]['category']) == lookup[target]['category'],
                    'Wrong related category')
            require(any(item.get(k) for k in ('reason', 'via', 'note', 'constraints', 'why')),
                    'Missing reason for related capability')
        refs.add(target)
    return refs


def match_query(q, lookup, data):
    category, term, intent = q['category'], q['term'], q['intent']
    if intent == 'field':
        field_error(data, term)
        return
    require(data['category'] == category and data['term'] == term, 'Lost query identity')
    require(isinstance(data['results'], list), 'Expected direct results array')
    refs = set()
    for hit in data['results']:
        key = hit['ref']
        require(key in lookup and key not in refs and ref(hit) == key, 'Fake/duplicate result')
        require(category == '*' or hit['category'] == category, 'Out-of-category direct result')
        same({k: hit[k] for k in lookup[key]}, lookup[key])
        require(hit['installation'] == '已装配' and hit['status'] == '需验证',
                'Hit incorrectly claims a verified feature')
        require(isinstance(hit['via'], list) and hit['via'] and all(hit['via']), 'Missing provenance')
        require(hit['constraints'] and hit['inspect'] == 'author inspect ' + key, 'No follow-up')
        refs.add(key)
    related = related_refs(data.get('related', []), lookup)
    require(not refs.intersection(related), 'Duplicate direct and related result')
    available = refs | related
    guidance = encode({k: v for k, v in data.items()
                       if k not in {'category', 'term', 'categories', 'results'}})
    notes = guidance + '\n' + '\n'.join(row['constraints'] for row in data['results'])
    if not refs:
        require(data.get('next') and (data.get('reason') or related or data.get('fieldHints')),
                'Zero results need a cause and next action')
    elif not data.get('check') and not data.get('next'):
        raise AssertionError('Missing next step')
    if intent == 'exact':
        same(refs, {term})
        require('id@version' in data['results'][0]['via'], 'Exact hit lacks version provenance')
    elif intent == 'scene':
        require(SCENES <= refs, 'Missing one or both scene entries')
        for hit in data['results']:
            if hit['ref'] in SCENES:
                params = hit['parameters']
                require(params['framing']['default'] is None
                        and params['camera']['default'] == 'orthographic', 'Defaults changed')
                mentions(params['framing']['range'], 'parallel@1', 'mild@1', 'natural@1')
        if term == '视角':
            require('orbit@1' in available, 'Missing control path')
    elif intent == 'parallel':
        mentions(encode(data), '正交', 'parallel@1')
        require(bool(SCENES & available), 'No usable scene')
    elif intent == 'rotation':
        mentions(notes, r'物体|物件|对象|刚体', r'相机|镜头|视角')
    elif intent == 'object-rotation':
        mentions(notes, r'物体|对象|刚体', r'姿态|角度|rotation|物理')
        require(available != {'orbit@1'}, 'Object rotation incorrectly mapped to orbit alone')
    elif intent == 'control':
        require('orbit@1' in available, 'No usable orbit path')
    elif intent == 'desk':
        require('studio@1' in refs, 'Missing studio')
    elif intent == 'both':
        require('orbit@1' in available and bool(SCENES & available), 'Need both camera and orbit paths')
        mentions(notes, r'framing|取景|构图|投影', r'空白|环绕|转镜|视角|orbit')
    elif intent == 'shape':
        mentions(notes, r'模型|三轴|轴向|缩放', r'投影|透视', r'画布|宽高比|纵横比')
    elif intent == 'fov':
        mentions(notes, r'fov|视场角|视野角', r'不能|不支持|不开放|无[法权]|固定|限制|未开放|不可|没有|不提供')
    elif intent == 'pitch':
        mentions(notes, r'俯仰|pitch', r'5\D{1,10}89')
    elif intent == 'empty':
        require(not available, 'Unrelated query suggested a capability')
        mentions(guidance, r'类别|分类', r'反馈|上报|缺口|提报|维护者')
    elif intent in ('click', 'drag', 'book', 'stack'):
        require(intent + '@1' in refs, 'Missing target capability')
    elif intent == 'lift':
        require('drag@1' in refs, 'Missing drag')
        mentions(notes, 'pushLift')
    elif intent == 'box':
        require('box@1' in refs, 'Missing box')
        mentions(notes, r'承重|支撑|stack@1')
    elif intent == 'row':
        require('row@1' in refs, 'Missing row')
        mentions(notes, r'\bX\b', r'\bZ\b')
    elif intent == 'toggle':
        require('click@1' in refs, 'Missing click')
        mentions(notes, 'action=toggle', r'\bon\b', r'状态', r'显示|画面|同步')
    elif intent == 'speed':
        require('wander@1' in refs, 'Missing wander')
        params = next(x for x in data['results'] if x['ref'] == 'wander@1')['parameters']
        same(params['lastSpeed']['unit'], 'm/s')
        mentions(params['lastSpeed']['range'], r'0\.001', '100')
        mentions(notes, 'eliminate', '最后')
    elif intent == 'zones':
        require({'countInZone@1', 'allReleased@1'} <= available, 'Missing zone/release paths')
        mentions(notes, '标签', '相交', '归属|错区', '去重')
    else:
        raise AssertionError('Unknown frozen criterion')
    require(not re.search(r'默认(?:已)?启用(?:新取景|预设|转镜)|可任意设置焦距|允许90°俯仰|相交即可正确归属',
                          notes), 'Unfounded promise')

def closure(lookup, selected):
    parents = []

    def visit(key):
        if key not in parents and key in lookup:
            parents.append(key)
            for required in lookup[key]['requires']:
                visit(required)

    for root in selected:
        visit(root)
    return parents


def inspect(lookup, selected, problem, response):
    same(response['refs'], selected)
    same(response['closure'], closure(lookup, selected))
    require(response['next'], 'No inspect follow-up')
    issues = response['issues']
    require(isinstance(issues, list), 'No issue array')
    if not problem:
        same(issues, [])
        same(response['status'], '需验证')
        return
    require(response['status'] == '受限' and issues, 'Invalid combination accepted')
    mentions(encode(issues), problem)
    if problem == 'E_CONFLICT':
        mentions(encode(issues), *selected)
    elif selected[-1] in FIELDS:
        field_hint(response, selected[-1])
    else:
        mentions(encode(issues), re.escape(selected[-1]))


def bad_search(error, raw):
    mentions(error, r'E_CAPABILITY', re.escape(raw))
    if raw in ('drag@2', 'drag@1'):
        mentions(error, r'behavior', r'drag@1')


def catalog(run):
    registry = run.registry
    lookup = {ref(row): row for row in registry}
    categories = list(dict.fromkeys(e['category'] for e in registry))
    require(len(lookup) == 29 and len(categories) == 7, 'Wrong frozen catalog')
    for row in registry:
        require(row['license'] and row['source'] and row['version'] == 1, 'Base descriptor')
        require(all(dep in lookup for dep in row['requires'] + row['conflicts']), 'Unknown link')
    rows = []
    func = []

    def add(label, op, args, test, code=0, stream=None):
        rows.append((label, op, args, test, code, stream))
        fn = {'list': 'findCapabilities', 'search': 'searchCapabilities',
              'inspect': 'inspectCombination'}[op]
        fnargs = [args] if op == 'inspect' else args
        wrapper = function_error if stream else function_value
        func.append((label, fn, fnargs, partial(wrapper, test)))

    for cat in [None, *categories]:
        expected = [e for e in registry if not cat or e['category'] == cat]
        args = [cat] if cat else []
        test = partial(same, expected=expected)
        add('list-' + (cat or 'all'), 'list', args, test)
        rows.append(('legacy-' + (cat or 'all'), 'legacy', args, test, 0, None))
    for label, args in [('empty-category', ['qa-empty']), ('empty-filter', ['scene', 'qa-empty'])]:
        add(label, 'list', args, partial(same, expected=[]))

    # The original 34, original A11.2 and private cases are counted once each.
    keywords = run.lock['terms']
    require(len(keywords) == 59 and len({(q['category'], q['term']) for q in keywords}) == 59,
            'Changed query matrix')
    for i, q in enumerate(keywords, 1):
        failure = q['intent'] == 'field'
        add(f'q-{i:02}', 'search', [q['category'], q['term']], partial(match_query, q, lookup),
            1 if failure else 0, 'E_CAPABILITY' if failure else None)
    intents = ['object-rotation', 'parallel', 'both', 'zones', 'scene']
    for i, (term, intent) in enumerate(zip(run.lock['boundary']['extra'], intents, strict=True), 1):
        q = dict(category='*', term=term, intent=intent)
        add(f'additional-{i}', 'search', ['*', term], partial(match_query, q, lookup))

    def combination(label, selected, error=None):
        add(label, 'inspect', selected, partial(inspect, lookup, selected, error), int(bool(error)))

    for key, row in lookup.items():
        args = [row['category'], key]
        q = dict(category=args[0], term=key, intent='exact')
        test = partial(match_query, q, lookup)
        add('exact-' + row['id'], 'search', args, test)
        # Check the legacy exact filter via the frozen descriptor and full CLI list above.
        func.append(('filter-' + row['id'], 'findCapabilities', args,
                     partial(function_value, partial(same, expected=[row]))))
        combination('inspect-' + row['id'], [key])
    combination('inspect-same-object', ['drag@1', 'click@1'], 'E_CONFLICT')
    combination('inspect-drag-wander', ['drag@1', 'wander@1'], 'E_CONFLICT')
    combination('inspect-cooperation', ['snap@1', 'drag@1'])
    combination('inspect-parents', ['studio@1', 'orbit@1'])
    for field in run.lock['boundary']['fieldAsExactInspectAssess']:
        tag = field.split('@')[0]
        if field != 'natural@1':  # q-17 already exercises exactly this command.
            add('wrong-field-' + tag, 'search', ['scene', field],
                partial(field_error, field=field), 1, 'E_CAPABILITY')
        combination('inspect-field-' + tag, [field], 'E_CAPABILITY')
    for index, word in enumerate(run.lock['boundary']['reject'][:5], 1):
        add(f'wrong-version-{index}', 'search', ['*', word],
            partial(bad_search, raw=word), 1, 'E_CAPABILITY')
        combination(f'inspect-unknown-{index}', [word], 'E_CAPABILITY')
    add('wrong-category', 'search', ['scene', 'drag@1'],
        partial(bad_search, raw='drag@1'), 1, 'E_CAPABILITY')
    run.batch(func)
    run.cli('validate-catalog', ['validate', 'Capability', 'runtime/contracts/registry.json'],
            kind='validation')
    for label, op, args, test, code, stream in rows:
        argv = ['capabilities'] if op == 'legacy' else ['author', op]
        run.cli(label, argv + args, test, code=code, stream=stream,
                kind='error' if stream else 'json')
    for name, args in [('unknown-category', ['qa-empty', '取景']),
                       ('missing-category', ['取景']), ('blank', ['scene', '  '])]:
        run.cli('usage-' + name, ['author', 'search', *args],
                lambda err: mentions(err, r'author search', r'类别|scene|\*'),
                code=1, kind='error', stream=r'E_(?:ARGS|CAPABILITY|EDIT|USAGE)')
    asset = 'cozy-home/acoustic-guitar@1'

    def authorized(value):
        same((value['matched'], value['restricted'], value['status']), (1, 0, '需验证'))
        same(len(value['results']), 1)
        model = value['results'][0]
        same((model['id'], model['license'], model['bytes']), (asset, 'CC0-1.0', 837536))
        same(model['sha256'], '77a05077600be5d19402c1b0fedadde0d470bcdad02eeeea558abb0a263532ea')
        require(model['source'] and 'ref' not in model and asset not in lookup, 'Asset confused with API')

    run.cli('asset-licensed', ['author', 'assets', asset], authorized)
    run.cli('asset-as-ref', ['author', 'inspect', asset],
            partial(inspect, lookup, [asset], 'E_CAPABILITY'), code=1)
    run.cli('recover-query', ['author', 'list', 'behavior', 'drag@1'],
            partial(same, expected=[lookup['drag@1']]))

