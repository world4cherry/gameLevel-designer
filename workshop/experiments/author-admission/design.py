"""AU07–11. Exercise the published shape and the old technical fixture, never a new level."""
from copy import deepcopy
from functools import partial

from catalog import FIELDS, field_hint, mentions, same
from evidence import FIXTURE, digest, encode, read, require, write


def design_record(registry):
    def goal(key, refs):
        return dict(id=key, requirement='核对可操作配置', basis='旧夹具与装配说明', positive='保持有效状态',
                    negative='越界或失配', measure='相对范围与状态', feedback='观察状态变化',
                    scope='data', refs=refs)

    return dict(task='技术夹具兼容性检查', key='lens-probe@2', catalog=digest(registry),
                challenge='区分视角与对象配置', controls='鼠标与单指', recovery='保留首错并恢复原件',
                observation='核对命中、姿态与画面', budget='within', permission='verified',
                questions=[], goals=[goal('scene', ['studio@1']), goal('objects', ['box@1', 'click@1'])])


def proposal(source, expected, problem, field, response):
    same(response['proposal'], expected)
    same(response['key'], source['key'])
    same(response['goals'], [{k: g[k] for k in ('id', 'scope', 'refs')} for g in source['goals']])
    require(response['advice'], 'Missing next step')
    if expected == 'A':
        same(response['issues'], [])
        mentions(response['advice'], r'检查|验证|自测|实测')
    elif expected in {'B', 'C'}:
        mentions(response['advice'], r'核心|停止' if expected == 'C' else r'缺口|扩展|维护')
    if problem:
        mentions(encode(response['issues']), problem)
    if field:
        field_hint(response, field)
        mentions(encode(response['issues']), r'/goals/1/refs/1|goals\[1\]\.refs\[1\]')


def assess(run):
    registry = run.root / 'runtime/contracts/registry.json'
    base = design_record(registry)

    def case(tag, expected, *, modify=None, problem=None, field=None, invalid=None):
        data = deepcopy(base)
        if modify:
            modify(data)
        if field:
            data['goals'][1]['refs'][1] = field
        path = run.work / 'selfcheck' / ('design-' + tag + '.json')
        write(path, data)
        args = ['author', 'assess', path.relative_to(run.root).as_posix()]
        if invalid:
            run.cli('assess-' + tag, args, lambda s: mentions(s, invalid),
                    kind='error', code=1, stream=r'E_DESIGN')
        else:
            run.cli('assess-' + tag, args, partial(proposal, data, expected, problem, field),
                    code=int(expected != 'A'))

    case('old-a', 'A')
    case('separate', 'A', modify=lambda d: d['goals'][1].update(
        refs=['click@1', 'drag@1'], basis='蓝块点击，另一物件拖动，不在同一对象'))
    case('extension', 'B', modify=lambda d: d['goals'][0].update(scope='extension'))
    case('core', 'C', modify=lambda d: d['goals'][1].update(scope='core'))
    case('budget', '待核定', modify=lambda d: d.pop('budget'), problem=r'预算|budget')
    case('budget-over', '待核定', modify=lambda d: d.update(budget='over'), problem=r'预算|budget')
    case('permission', '待核定', modify=lambda d: d.update(permission='unknown'),
         problem=r'权限|许可|permission')
    case('empty-refs', '待核定', modify=lambda d: d['goals'][0].update(refs=[]),
         problem=r'能力|引用|refs')
    case('question', '待核定', modify=lambda d: d.update(questions=['需先核对条件']), problem='需先核对条件')
    case('missing', '待核定', modify=lambda d: d['goals'][0].update(refs=['unknown-probe@1']),
         problem='unknown-probe@1')
    for before, after, expected in [('data', 'extension', 'B'), ('core', 'extension', 'C'),
                                    ('extension', 'core', 'C')]:
        def conflict(d):
            d['questions'].append('未决问题')
            d['goals'][0]['scope'] = before
            d['goals'][1]['scope'] = after
        case(before + '-' + after, expected, modify=conflict, problem='未决问题')
    for field in run.lock['boundary']['fieldAsExactInspectAssess']:
        case('field-' + field.split('@')[0], '待核定', field=field, problem=field)
    case('typed', None, modify=lambda d: d['goals'][1].update(refs=7), invalid='/goals/1/refs')
    case('duplicate', None, modify=lambda d: d['goals'][1].update(id='scene'), invalid='/goals/1/id')
    case('bad-scope', None, modify=lambda d: d['goals'][0].update(scope='none'), invalid='/goals/0/scope')
    case('bad-basis', None, modify=lambda d: d['goals'][1].update(basis=[]), invalid='/goals/1/basis')
    case('recover', 'A')


def level_variant(profile='natural@1', movable=True):
    level = read(FIXTURE / 'data/levels/lens-probe/2/level.json')
    scene = level['scene']
    scene['camera'] = FIELDS[profile]
    scene['framing'].update(profile=profile, min=[-2, -0.21, -1.6])
    if not movable:
        del scene['orbit']
    return level


def verify_refs(level, lookup, response):
    require(isinstance(response, list), 'Expected references array')
    refs = {r['ref']: r for r in response}
    require(len(refs) == len(response) and not set(FIELDS).intersection(refs), 'Duplicate or field in refs')
    for key, row in refs.items():
        require(row['category'] == lookup[key]['category'] and row['paths'], 'Invalid reference')
    scene = level['scene']

    def at(name, path):
        require(path in refs[name]['paths'], 'Untraced reference ' + name + ' at ' + path)

    at(scene['template'], '/scene/template')
    if scene['template'] == 'railway@1':
        at('studio@1', '/scene/template')
    else:
        require('railway@1' not in refs, 'Unselected template')
    if 'orbit' in scene:
        at('orbit@1', '/scene/orbit')
        at('pointer@1', '/scene/orbit')
    else:
        require('orbit@1' not in refs, 'False orbit reference')
    for i, obj in enumerate(level['objects']):
        path = f'/objects/{i}'
        if 'material' in obj['physics']:
            at('impact@1', path + '/physics/material')
        for j, behavior in enumerate(obj.get('behaviors', [])):
            key = behavior['type'] + '@1'
            at(key, f'{path}/behaviors/{j}/type')
            if key == 'drag@1':
                at('pointer@1', f'{path}/behaviors/{j}/type')
    if not any('material' in o['physics'] for o in level['objects']):
        require('impact@1' not in refs, 'False material reference')
    at('showSuccess@1', '/onWin/0/type')


def level_case(run, tag, level, failure=None, location=None, refs=True):
    path = run.work / 'selfcheck' / ('config-' + tag + '.json')
    write(path, level)
    key = path.relative_to(run.root).as_posix()
    lookup = {f"{c['id']}@{c['version']}": c for c in run.registry}
    commands = [('validate', ['validate', 'Level', key])]
    if refs:
        commands.append(('refs', ['author', 'refs', key]))
    for name, args in commands:
        if failure:
            run.cli(name + '-' + tag, args, lambda err: mentions(err, location),
                    code=1, kind='error', stream=failure)
        elif name == 'validate':
            run.cli(name + '-' + tag, args, kind='validation')
        else:
            run.cli(name + '-' + tag, args, partial(verify_refs, deepcopy(level), lookup))
    return key

def decisions(run):
    """AU10 records are plans over isolated variants. Visual or playability claims require new evidence."""
    options = [
        ('rail', 'parallel@1', False, '前后站点要按世界单位比齐，固定正交消除深度缩放。',
         '轨道末站与相邻站的触达差，核两个端点和中间站。', '保持站点间遮挡，不穿过前景拾取。'),
        ('desk', 'mild@1', True, '近远两块同时入镜，先以弱透视控制前后尺寸差，留出转镜入口。',
         '远侧可见面的短边与空白拖动区。', '保留前后关系，不通过压扁模型消除遮挡。'),
        ('space', 'natural@1', True, '比较远近关系，先用自然透视，允许侧看。',
         '远端边角点选与转镜后同物体的再次命中。', '从侧面确认被挡目标，不允许穿透。'),
        ('legacy', None, False, '固定点选无需转镜，保留旧的缺省正交，避免改动已有开局。',
         '屏幕边缘的首个可点击面。', '原始前景保留，被挡时核其他入口。'),
    ]
    records = []
    for tag, profile, movable, reason, narrow, occlusion in options:
        level = level_variant(profile or 'parallel@1', movable)
        scene = level['scene']
        if tag == 'legacy':
            del scene['framing'], scene['camera']
        if tag == 'rail':
            obj = level['objects'][2]
            obj['physics'].update(type='kinematic', translations=[True, False, False])
            obj['behaviors'] = [dict(type='drag', plane='XZ', rail=[-0.95, 1.75, 0.45])]
            scene['template'] = 'railway@1'
            scene['framing']['max'][0] = 2.3
        key = level_case(run, 'decision-' + tag, level)
        records.append(dict(case=tag, input=key, scene=scene, initialReason=reason,
                            adjustment='首选静态核对，无实绘调整。实测不满足可操作性时再比对取景。',
                            rangeBasis=('沿用旧构图，另核目标轮廓' if not profile else
                                        '两块各含半宽 0.4 米和作用点，含默认或显式中心。' +
                                        ('轨道末站 1.75 米加半宽不得出界。' if tag == 'rail' else '')),
                            narrowAction=narrow, retainedOcclusion=occlusion,
                            verification='四屏原图与叠图，核最窄短边、鼠标及单指实收。转镜后重取对象。',
                            boundary='44 CSS px 以下复核。必要操作无合法入口即阻断。未实绘、未实收。'))
    write(run.out / 'decisions.json', records)


def configurations(run):
    # Only individual protocol documents from the old fixture are varied, never played or published.
    for profile in ('parallel@1', 'mild@1', 'natural@1'):
        for movable in (False, True):
            level_case(run, profile.split('@')[0] + ('-orbit' if movable else '-fixed'),
                       level_variant(profile, movable))
    for projection in ('orthographic', 'perspective'):
        level = level_variant(movable=False)
        del level['scene']['framing']
        level['scene']['camera'] = projection
        level_case(run, 'legacy-' + projection, level)
    level = level_variant()
    level['objects'][1]['physics']['material'] = 'wood'
    level_case(run, 'material', level)
    level['onWin'][0]['type'] = 'impact'
    level_case(run, 'onwin-impact', level, 'E_CONST', '/onWin/0/type')
    level = level_variant()
    obj = level['objects'][2]
    obj['physics']['type'] = 'dynamic'
    drag = dict(type='drag', plane='XZ')
    snap = dict(type='snap', position=obj['position'], radius=0.25)
    obj['behaviors'] = [drag, snap]
    level_case(run, 'separate-objects', level)
    obj['behaviors'] = [drag, dict(type='click', action='toggle')]
    level_case(run, 'same-object', level, 'E_CONFLICT', '/objects/2/behaviors/1/type')
    obj['behaviors'] = [snap]
    level_case(run, 'missing-drag', level, 'E_DEPENDENCY', '/objects/2/behaviors/0/type')
    for tag, mutate, code, path in [
        ('orbit-string', lambda s: s.update(orbit='orbit@1'), 'E_TYPE', '/orbit'),
        ('no-camera', lambda s: s.pop('camera'), 'E_DEPENDENCIES', '/camera'),
        ('projection', lambda s: s.update(camera='orthographic'), 'E_CONFLICT', '/camera'),
        ('center', lambda s: s['framing']['min'].__setitem__(0, 0.1), 'E_RANGE', '/framing/min/0'),
        ('reversed', lambda s: s['framing']['max'].__setitem__(2, -2), 'E_RANGE', '/framing/max/2'),
        ('zoom-min', lambda s: s['orbit'].update(minZoom=1.1), 'E_RANGE', '/orbit/minZoom'),
        ('zoom-max', lambda s: s['orbit'].update(maxZoom=0.95), 'E_RANGE', '/orbit/maxZoom'),
        ('profile', lambda s: s['framing'].update(profile='mild@2'), 'E_ENUM', '/framing/profile'),
    ]:
        level = level_variant()
        mutate(level['scene'])
        level_case(run, tag, level, code, '/scene' + path, refs=tag == 'orbit-string')
    for art, center in [(True, 0.4), (False, 0.6)]:
        level = level_variant()
        del level['scene']['orbit']['center']
        if art:
            level['scene']['art'] = 'art@1'
        level['scene']['framing']['max'][1] = center
        tag = 'art' if art else 'plain'
        level_case(run, tag + '-inclusive-center', level)
        level['scene']['framing']['max'][1] = center - 0.01
        level_case(run, tag + '-excluded-center', level, 'E_RANGE', '/scene/framing/max/1', refs=False)
    level_case(run, 'recovered', level_variant())


def contracts(run):
    assess(run)
    decisions(run)
    configurations(run)

