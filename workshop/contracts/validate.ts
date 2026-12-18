import Ajv from 'ajv'
import Level from './Level.schema.json'
import Capability from './Capability.schema.json'
import Solution from './Solution.schema.json'
import Acceptance from './Acceptance.schema.json'
import Report from './Report.schema.json'
import registry from './registry.json'
import type { Condition, Level as LevelData } from '../engine/types'

const ajv = new Ajv({ schemas: [Solution, Level, Capability, Acceptance, Report], ownProperties: true })
const checkers = new Map([Solution, Level, Capability, Acceptance, Report].map(s => [s.title, ajv.getSchema(s.$id)!]))

export class ContractError extends Error {
  constructor(readonly protocol: string, readonly path: string, readonly code: string, detail: string) {
    super(`${protocol} ${path || '/'} ${code}: ${detail}`)
  }
}
function fail(name: string, path: string, code: string, detail: string): never {
  throw new ContractError(name, path, code, detail)
}
function shape(name: string, data: any, prefix = '') {
  const check = checkers.get(name)
  if (!check) fail(name, '/', 'E_PROTOCOL', 'unknown protocol')
  if (data?.schemaVersion !== undefined && data.schemaVersion !== 1) {
    fail(name, prefix + '/schemaVersion', 'E_VERSION', '未知主版本；请先迁移至 schemaVersion 1，再校验')
  }
  if (!check(data)) {
    const err = check.errors![0]!
    const field = err.params.missingProperty ?? err.params.additionalProperty
    const tail = field == null ? '' : '/' + String(field).replace(/~/g, '~0').replace(/\//g, '~1')
    if (name==='Level' && err.keyword==='false schema' && err.instancePath.endsWith('/physics/parts')) {
      fail(name,err.instancePath,'E_CONFLICT','choose either parts or collider')
    }
    // Existing callers key off E_CONST for an unknown behavior, even after expanding the list.
    const code = name === 'Level' && /\/behaviors\/\d+\/type$/.test(err.instancePath) && err.keyword === 'enum'
      ? 'E_CONST' : 'E_' + err.keyword.toUpperCase().replace(/ /g, '_')
    fail(name, prefix + err.instancePath + tail, code, err.message ?? 'invalid')
  }
}

const key = (c: any) => `${c.id}@${c.version}`
const builtin = new Map(registry.map(c => [key(c), c]))
function catalog(rows: any[], single = false) {
  if (!rows.length) fail('Capability', '/', 'E_EMPTY', 'empty registry')
  const entries = new Map<string, any>(single ? builtin : [])
  const path = (i: number) => single ? '' : '/' + i
  rows.forEach((c, i) => {
    shape('Capability', c, path(i))
    if (!single && entries.has(key(c))) fail('Capability', path(i) + '/id', 'E_DUPLICATE', key(c))
    entries.set(key(c), c)
  })
  rows.forEach((c, i) => {
    for (const rel of ['requires', 'conflicts']) {
      c[rel].forEach((ref: string, j: number) => {
        const at = path(i) + '/' + rel + '/' + j
        if (!entries.has(ref)) fail('Capability', at, 'E_REF', ref)
        if (ref === key(c) || (rel === 'requires' && c.conflicts.includes(ref))) fail('Capability', at, 'E_CONFLICT', ref)
      })
    }
    const closure = new Set<string>()
    const stack = new Set<string>()
    function visit(ref: string) {
      if (stack.has(ref)) fail('Capability', path(i) + '/requires', 'E_CYCLE', ref)
      if (closure.has(ref)) return
      stack.add(ref)
      entries.get(ref)?.requires.forEach(visit)
      stack.delete(ref)
      closure.add(ref)
    }
    visit(key(c))
    for (const ref of closure) {
      if (entries.get(ref)?.conflicts.some((x: string) => closure.has(x))) fail('Capability', path(i) + '/requires', 'E_CONFLICT', ref)
    }
  })
}
catalog(registry)

/** Bound recursion before Ajv traverses the recursive condition schema. */
function checkTreeSize(root:unknown) {
  let nodes = 0
  function walk(node:any, path:string, depth:number) {
    if (++nodes > 1024 || depth > 32) fail('Level', path, 'E_LIMIT', 'condition tree exceeds 32 levels or 1024 nodes')
    if (node?.child) walk(node.child, path+'/child', depth+1)
    if (Array.isArray(node?.children)) node.children.forEach((c:unknown,i:number) => walk(c,path+'/children/'+i,depth+1))
  }
  walk(root,'/winCondition',1)
}

function acceptsEmpty(rule:Extract<Condition,{type:'countInZone'}>) {
  const n = rule.value as number
  switch (rule.op) {
    case 'between': return Array.isArray(rule.value) && rule.value[0] === 0
    case 'approx': return n <= rule.tolerance!
    case '==': return n === 0
    case '!=': return n !== 0
    case '<': return 0 < n
    case '<=': return 0 <= n
    case '>': return 0 > n
    case '>=': return 0 >= n
  }
}

function levelRefs(data: LevelData) {
  const used = new Set<string>()
  function use(ref: string, category: string, path: string, scope = used) {
    const entry = builtin.get(ref)
    if (!entry || entry.category !== category) fail('Level', path, 'E_CAPABILITY', ref)
    if (scope.has(ref)) return
    for (const prev of scope) {
      if ((entry.conflicts as string[]).includes(prev) || (builtin.get(prev)!.conflicts as string[]).includes(ref)) fail('Level', path, 'E_CONFLICT', ref)
    }
    scope.add(ref)
    for (const dep of entry.requires) use(dep, builtin.get(dep)!.category, path, scope)
  }
  function component(c: any, category: string, path: string, scope = used) {
    use(`${c.type}@${c.version ?? 1}`, category, path + '/type', scope)
  }
  use(data.scene.template, 'scene', '/scene/template')
  const ids = new Set<string>()
  const toggleIds = new Set<string>()
  const eliminableTags = new Set<string>()
  function register(id:string, path:string) {
    if (ids.has(id)) fail('Level', path + '/id', 'E_DUPLICATE', id)
    ids.add(id)
  }
  data.objects.forEach((o,i) => {
    const path = '/objects/' + i
    register(o.id,path)
    use(o.prefab, 'object', path + '/prefab')
    function sphere(shape:string|undefined, size:number[]|undefined, at:string) {
      if (shape==='ball' && size?.some(v=>v!==size[0])) fail('Level',at+'/size','E_SPHERE','equal diameters required')
    }
    sphere(builtin.get(o.prefab)?.geometry?.collider,o.size,path)
    const {collider,parts} = o.physics
    if (collider) sphere(collider.shape,collider.size,path+'/physics/collider')
    parts?.forEach((part,k)=>sphere(part.shape,part.size,path+'/physics/parts/'+k))
    const seen = new Set<string>()
    // Two distinct objects can have different gestures. Check incompatibilities per object.
    const behaviors = new Set<string>()
    const drag = o.behaviors?.some(b=>b.type==='drag')
    o.behaviors?.forEach((b,j) => {
      const at = path+'/behaviors/'+j
      component(b, 'behavior', at, behaviors)
      if (seen.has(b.type)) fail('Level',at+'/type','E_DUPLICATE',b.type)
      seen.add(b.type)
      if (b.type === 'drag' && o.physics.type === 'fixed') fail('Level',path+'/physics/type','E_DEPENDENCY','fixed body cannot drag')
      if (b.type === 'snap' && !drag) fail('Level',at+'/type','E_DEPENDENCY','snap requires drag')
      if (b.type==='click' && b.action!=='toggle' && b.initial!==undefined) fail('Level',at+'/initial','E_DEPENDENCY','initial requires toggle')
      if (b.type==='click' && b.action==='toggle') toggleIds.add(o.id)
      if (b.type==='click' && b.action==='eliminate') o.tags?.forEach(tag=>eliminableTags.add(tag))
      if (b.type==='wander') {
        if (o.physics.type!=='kinematic') fail('Level',path+'/physics/type','E_DEPENDENCY','wander requires kinematic')
        if (b.min.some((v,k)=>v>b.max[k])) fail('Level',at+'/min','E_RANGE','min must not exceed max')
      }
    })
  })
  data.zones.forEach((z,i)=>register(z.id,'/zones/'+i))
  const objects = new Map(data.objects.map(o=>[o.id,o]))
  const tags = new Set(data.objects.flatMap(o=>o.tags??[]))
  const zones = new Set(data.zones.map(z=>z.id))
  function rule(c:Condition,path:string,negated=false,parent?:Condition,grandparent?:Condition) {
    component(c,'rule',path)
    if ('child' in c) rule(c.child,path+'/child',c.type==='not' ? !negated : negated,c,parent)
    if ('children' in c) c.children.forEach((child,i)=>rule(child,path+'/children/'+i,negated,c,parent))
    if ('target' in c && !objects.has(c.target)) fail('Level',path+'/target','E_REF',c.target)
    if ('tag' in c && !tags.has(c.tag)) fail('Level',path+'/tag','E_TARGET',c.tag)
    if ('op' in c) {
      if (Array.isArray(c.value) && c.value[0] > c.value[1]) fail('Level',path+'/value','E_RANGE','min must not exceed max')
      if (c.type!=='compare' && [c.value].flat().some(n=>typeof n!=='number'||!Number.isSafeInteger(n)||n<0))
        fail('Level',path+'/value','E_RANGE','count requires nonnegative integers')
    }
    if (c.type==='compare' && c.property==='on' && !toggleIds.has(c.target)) {
      fail('Level',path+'/target','E_DEPENDENCY','on requires click.toggle on '+c.target)
    }
    if (c.type==='eliminated' && !eliminableTags.has(c.tag)) {
      fail('Level',path+'/tag','E_DEPENDENCY','eliminated requires click.eliminate on a member of '+c.tag)
    }
    if (c.type==='countInZone') {
      if (!zones.has(c.zone)) fail('Level',path+'/zone','E_REF',c.zone)
      // A zero-capable clearance predicate may not bypass the original guards via NOT, ANY or alternate comparisons.
      if (acceptsEmpty(c)!==negated) {
        if (negated || parent?.type!=='all' || grandparent?.type!=='hold') fail('Level',path,'E_DEPENDENCY','clearance requires hold(all(...))')
        const siblings = parent.children
        const list = path.slice(0,path.lastIndexOf('/'))
        if (siblings.length<3) fail('Level',list,'E_MINITEMS','clearance needs three guards')
        for (const kind of ['targetsValid','allReleased','countInZone']) {
          if (!siblings.some(s=>s.type===kind && 'tag' in s && s.tag===c.tag &&
            (s.type!=='countInZone'||(s.zone===c.zone&&s.op==='=='&&s.value===0))))
            fail('Level',list,'E_DEPENDENCY','missing '+kind+' for '+c.tag+' at '+c.zone)
        }
      }
    }
  }
  rule(data.winCondition,'/winCondition')
  component(data.onWin[0], 'feedback', '/onWin/0')
  const motion = data.onWin[0].motion
  if (motion && !objects.has(motion.target)) fail('Level','/onWin/0/motion/target','E_REF',motion.target)
  if (motion?.finish) {
    const {axis,direction,line}=motion.finish
    if (direction*(motion.to['xyz'.indexOf(axis)]-line)<=0)
      fail('Level','/onWin/0/motion/finish/line','E_RANGE','destination must be beyond the finish plane')
  }
}

/** Only case-based runs have an Acceptance document; solution and fault-injection runs use runner IDs. */
export function validateCaseReport(report: any, level: any, acceptance: any): void {
  validate('Acceptance', acceptance, level)
  validate('Report', report, level)
  if (!acceptance.cases.some((c: any) => c.id === report.caseId)) {
    fail('Report', '/caseId', 'E_REF', 'case not found in Acceptance')
  }
}

/** Schema defaults are annotations. Never rewrite input, load remote schemas or run user code. */
export function validate(name: string, data: any, level?: any): void {
  if (name === 'Capability') return Array.isArray(data) ? catalog(data) : catalog([data], true)
  if (name === 'Level') checkTreeSize(data?.winCondition)
  shape(name, data)
  if (name === 'Level') return levelRefs(data)
  if (!level) fail(name, '/levelId', 'E_CONTEXT', 'provide the Level document')
  validate('Level', level)
  for (const field of ['levelId', 'revision', 'seed']) {
    if (data[field] !== level[field === 'levelId' ? 'id' : field]) fail(name, '/' + field, 'E_REF', 'Level mismatch')
  }
  const objects = new Set(level.objects.map((o: any) => o.id))
  function steps(items: any[], base: string) {
    let pressed = false
    items.forEach((step, i) => {
      const path = `${base}/${i}`
      if (step.target != null && !objects.has(step.target)) fail(name, path + '/target', 'E_REF', step.target)
      if (step.type === 'wait') return
      if (pressed !== ['move', 'up'].includes(step.type)) fail(name, path + '/type', 'E_SEQUENCE', step.type)
      pressed = step.type === 'down' || step.type === 'move'
    })
    if (pressed && name === 'Solution') fail(name, base, 'E_SEQUENCE', 'missing up')
  }
  if (name === 'Solution') steps(data.steps, '/steps')
  if (name === 'Acceptance') {
    const seen = new Set<string>()
    data.cases.forEach((c: any, i: number) => {
      if (seen.has(c.id)) fail(name, `/cases/${i}/id`, 'E_DUPLICATE', c.id)
      if (c.source !== data.cases[0].source) fail(name, `/cases/${i}/source`, 'E_SOURCE', 'separate independent and author cases')
      seen.add(c.id)
      steps(c.steps, `/cases/${i}/steps`)
    })
  }
  if (name === 'Report') {
    data.input.forEach((step: any, i: number) => {
      for (const field of ['target', 'hitId']) {
        if (step[field] != null && !objects.has(step[field])) fail(name, `/input/${i}/${field}`, 'E_REF', String(step[field]))
      }
    })
  }
}
