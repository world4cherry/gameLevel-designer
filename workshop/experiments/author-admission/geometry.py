"""AU13–14 static checks on isolated variants of the same old protocol fixture."""
from collections import Counter
from contextlib import ExitStack
from functools import partial

from catalog import same
from design import level_variant
from evidence import require
from review import ATTEMPTS, attempt, isolated
from transfer import OPTIONAL, SOURCES, optional_sources


def motion(tag):
    data = level_variant()
    obj = data['objects'][2]
    if tag == 'rail':
        obj.update(physics=dict(type='kinematic', translations=[True, False, False]),
                   behaviors=[dict(type='drag', plane='XZ', rail=[-2.15, 2.35, 0.5])])
        expected = [('rail', 'x', 'min', 0.55), ('rail', 'x', 'max', 0.75)]
    elif tag == 'wander':
        obj['physics'] = {'type': 'kinematic'}
        obj['behaviors'].append(dict(type='wander', speed=1,
                                     min=[0.7, 0.4, -1.55], max=[0.9, 0.4, 1.55]))
        expected = [('wander', 'z', 'min', 0.35), ('wander', 'z', 'max', 0.35)]
    elif tag == 'carry':
        obj.update(physics=dict(type='dynamic', lockRotation=False, pushable=True),
                   behaviors=[dict(type='drag', plane='XZ', gesture='pushLift',
                                   canPush=True, carryHeight=1.0, liftMode='vertical'),
                              dict(type='snap', radius=0.25, position=[1.85, 0.4, 0.4],
                                   aimHeight=1.8, viaTop=True)])
        expected = [('carry', 'y', 'max', 0.3), ('snap', 'x', 'max', 0.25),
                    ('aim', 'y', 'max', 0.7)]
    elif tag == 'anchors':
        obj['tags'] = ['probe']
        data['zones'] = [dict(id='anchor', shape='box', center=[0, 0.4, 2], size=[0.4, 0.4, 0.4])]
        data['winCondition'] = dict(type='any', children=[
            data['winCondition'], dict(type='at', target='red', position=[-2.25, 0.4, 0], tolerance=0.1),
            dict(type='countInZone', zone='anchor', tag='probe', op='==', value=1)])
        expected = [('at', 'x', 'min', 0.25), ('zone', 'z', 'max', 0.4)]
    elif tag == 'large-support':
        data['objects'][0]['size'] = [12, 0.2, 12]
        expected = []
    else:
        raise ValueError(tag)
    return data, expected


def check_motion(tag, expected, result):
    require(result['stable']['status'] == 'unknown', 'Static result cannot prove motion')
    if tag in {'carry', 'wander', 'rail'}:
        require(any(r['code'] == 'framing-live-required' and r['id'] == 'red'
                    for r in result['issues']), 'Motion must still require review')
    area = result['camera']['framing']
    actual = []
    for finding in result['issues']:
        if finding['code'] != 'framing-outside':
            continue
        same((finding['severity'], finding['id']), ('review', 'red'))
        item = finding['evidence']
        for axis in item['axes']:
            index = 'xyz'.index(axis)
            for side, sign in [('min', -1), ('max', 1)]:
                d = sign * (item['bounds'][side][index] - area[side][index])
                if d > 1e-6:
                    actual.append((item['stage'], axis, side, round(d, 6), item['source']))
    targets = Counter()
    for stage, axis, side, distance in expected:
        sources = ['trigger'] if stage in ('aim', 'at', 'zone') else ['colliders', '/objects/2']
        for origin in sources:
            targets[stage, axis, side, distance, origin] += 1
    same(Counter(actual), targets)


def offset_layout(run):
    sources = optional_sources(run)
    level, art = sources[SOURCES[0]], sources[OPTIONAL[0]]
    level['scene']['framing']['min'][0] = -1.5
    art['models'][1]['parts'][0]['at'][0] = -0.65
    # Unbound scenery is deliberately wider than the operating area.
    art['models'].append(dict(parts=[dict(shape='box', at=[0, 0.5, -3],
                                         size=[8, 2, 0.2], color='#999999')]))
    return level, art


def check_offset(data):
    outside = [i for i in data['issues'] if i['code'] == 'framing-outside']
    same(len(outside), 1)
    row = outside[0]['evidence']
    same((row['id'], row['stage'], row['axes']), ('blue', 'initial', ['x']))
    require(row['source'] != 'colliders', 'The collider still fits')
    require(abs(row['bounds']['min'][0] + 1.90) <= 1e-6, 'Lost model offset')
    require(abs(data['camera']['framing']['min'][0] - row['bounds']['min'][0] - 0.4) <= 1e-6,
            'Wrong model exceedance')


def geometry(run):
    path = run.work / SOURCES[0]
    for tag in ('rail', 'wander', 'carry', 'anchors', 'large-support'):
        level, expected = motion(tag)
        with isolated(run, path, 'motion-' + tag, level):
            attempt(run, 'motion-' + tag, ['layout', 'lens-probe@2'], partial(check_motion, tag, expected))
    level, art = offset_layout(run)
    with ExitStack() as scope:
        scope.enter_context(isolated(run, path, 'offset-level', level))
        scope.enter_context(isolated(run, run.work / OPTIONAL[0], 'offset-layout', art))
        scope.enter_context(isolated(run, path.with_name('art.json'), 'generated-art'))
        row, _ = run.cli('offset-compose', ['compose', 'lens-probe@2'],
                         lambda d: same((d['id'], d['revision']), ('lens-probe', 2)),
                         stream='记录', writes=ATTEMPTS + r'|projects/lens-probe/data/levels/lens-probe/2/art\.json')
        if row['ok']:
            attempt(run, 'offset-layout', ['layout', 'lens-probe@2'], check_offset)

