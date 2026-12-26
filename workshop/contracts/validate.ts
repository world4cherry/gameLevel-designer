import Ajv from 'ajv'
import Level from './Level.schema.json'
import Capability from './Capability.schema.json'
import Solution from './Solution.schema.json'
import Acceptance from './Acceptance.schema.json'
import Report from './Report.schema.json'
import registry from './registry.json'
import {trustedPredicates} from './assembly'
import {bindPredicate, descriptor, type PredicateNode} from './predicates'
import {ContractError} from './errors'
export {ContractError} from './errors'
import type { Condition, Level as LevelData } from '../engine/types'

const ajv = new Ajv({ schemas: [Solution, Level, Capability, Acceptance, Report], ownProperties: true })
const checkers = new Map([Solution, Level, Capability, Acceptance, Report].map(s => [s.title, ajv.getSchema(s.$id)!]))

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

const key = (c: {id:string,version:number}) => `${c.id}@${c.version}`
const reserved = new Set(['predicate',...registry.map(c=>c.id)])
const installed=trustedPredicates.map(({evaluate,...metadata})=>({...structuredClone(metadata),evaluate}))
const extensions=installed.map((pkg,i)=>{
  if(reserved.has(pkg.id))fail('Capability','/predicates/'+i+'/id','E_DUPLICATE',pkg.id)
  reserved.add(pkg.id)
  return descriptor(pkg,i)
})
const assembled=[...registry,...extensions]
const entries = new Map(assembled.map(c => [key(c), c]))
const prefabs = new Map(registry.filter(c=>c.geometry).map(c=>[key(c),c.geometry!]))
const predicates=new Map(installed.map(pkg=>[key(pkg),pkg]))
export function resolvePredicate(node:PredicateNode,path:string) {
  const pkg=predicates.get(key(node))
  if(!pkg || pkg.version!==node.version || pkg.id!==node.id)fail('Level',path+'/id','E_CAPABILITY',key(node))
  return bindPredicate(pkg,node,path)
}

export function capabilities(){
  return structuredClone(assembled)
}

function catalog(rows: any[], single = false) {
  if (!rows.length) fail('Capability', '/', 'E_EMPTY', 'empty registry')
  const entries = new Map<string, any>(single ? assembled.map(c=>[key(c),c] as const) : [])
  const seen=new Set<string>()
  const path = (i: number) => single ? '' : '/' + i
  rows.forEach((c, i) => {
    shape('Capability', c, path(i))
    if (seen.has(c.id)) fail('Capability', path(i) + '/id', 'E_DUPLICATE', key(c))
    seen.add(c.id)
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
catalog(assembled)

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

type Reference = {ref:string,category:string,paths:string[]}
function checkFraming({framing,camera,orbit,art}: LevelData['scene']) {
  if(!framing)return
  const {profile,min,max}=framing
  const projection=profile==='parallel@1'?'orthographic':'perspective'
  if(camera!==projection)
    fail('Level','/scene/camera','E_CONFLICT',profile+' requires '+projection)
  const center=orbit?.center??[0,art ? .4 : .6,0]
  for(let i=0;i<3;i++){
    if(max[i]<=min[i])
      fail('Level','/scene/framing/max/'+i,'E_RANGE','max must be greater than min on each axis')
    if(min[i]>center[i]||max[i]<center[i]){
      const bound=min[i]>center[i]?'min':'max'
      fail('Level','/scene/framing/'+bound+'/'+i,'E_RANGE','bounds must include camera centre ['+center.join(',')+']')
    }
  }
  if((orbit?.minZoom??.75)>1)
    fail('Level','/scene/orbit/minZoom','E_RANGE','framing requires minZoom <= 1')
  if((orbit?.maxZoom??1.8)<1)
    fail('Level','/scene/orbit/maxZoom','E_RANGE','framing requires maxZoom >= 1')
}

export function capabilityReferences(data:LevelData) {
  checkTreeSize(data?.winCondition)
  shape('Level',data)
  const references=new Map<string,Reference>()
  levelRefs(data,references)
  return [...references.values()]
}

function levelRefs(data: LevelData,references?:Map<string,Reference>) {
  const used = new Set<string>()
  const active = new Set<string>()
  function use(ref: string, category: string, path: string, scope = used) {
    const entry = entries.get(ref)
    if (!entry || entry.category !== category) fail('Level', path, 'E_CAPABILITY', ref)
    if(references){
      const row=references.get(ref)??{ref,category,paths:[] as string[]}
      if(row.paths.at(-1)!==path)row.paths.push(path)
      references.set(ref,row)
    }
    if (scope.has(ref) && !references) return
    for (const prev of scope) {
      if ((entry.conflicts as string[]).includes(prev) || (entries.get(prev)!.conflicts as string[]).includes(ref)) fail('Level', path, 'E_CONFLICT', ref)
    }
    scope.add(ref)
    active.add(ref)
    for (const dep of entry.requires) use(dep, entries.get(dep)!.category, path, scope)
  }
  function component(c: any, category: string, path: string, scope = used) {
    use(`${c.type}@${c.version ?? 1}`, category, path + '/type', scope)
  }
  use(data.scene.template, 'scene', '/scene/template')
  const orbit=data.scene.orbit
  if (orbit) {
    use('orbit@1','interaction','/scene/orbit')
    if ((orbit.minPitch??25)>(orbit.maxPitch??85))
      fail('Level','/scene/orbit/minPitch','E_RANGE','minPitch must not exceed maxPitch')
    if ((orbit.minZoom??.75)>(orbit.maxZoom??1.8))
      fail('Level','/scene/orbit/minZoom','E_RANGE','minZoom must not exceed maxZoom')
  }
  checkFraming(data.scene)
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
    function dimensions(shape:string|undefined, size:number[]|undefined, at:string) {
      if (shape==='ball' && size?.some(v=>v!==size[0])) fail('Level',at+'/size','E_SPHERE','equal diameters required')
      if (shape==='cylinder' && size && size[0]!==size[2]) fail('Level',at+'/size','E_RANGE','cylinder needs matching X and Z diameters')
    }
    dimensions(prefabs.get(o.prefab)?.collider,o.size,path)
    const {collider,parts} = o.physics
    if (o.physics.material) use('impact@1','feedback',path+'/physics/material')
    if (o.physics.pushable && o.physics.type!=='dynamic')
      fail('Level',path+'/physics/pushable','E_DEPENDENCY','pushable requires dynamic')
    if (collider) dimensions(collider.shape,collider.size,path+'/physics/collider')
    parts?.forEach((part,k)=>dimensions(part.shape,part.size,path+'/physics/parts/'+k))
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
      if (b.type==='drag') {
        if(b.rail){
          const axes=o.physics.translations
          if(o.physics.type!=='kinematic'||!axes||axes[1]||axes[0]===axes[2]||
             b.gesture||b.lift||b.canPush||b.liftMode&&b.liftMode!=='fixed'||o.behaviors?.length!==1)
            fail('Level',at+'/rail','E_CONFLICT','rail requires kinematic drag on one horizontal axis only')
          const axis=axes[0]?0:2
          const [lo,hi,step]=b.rail
          const limit=axis===0?4:3.5
          const station=(v:number)=>Math.abs((v-lo)/step-Math.round((v-lo)/step))<1e-6
          if(Math.round((hi-lo)/step)<1||lo< -limit||hi>limit||o.position[axis]<lo||o.position[axis]>hi||!station(hi)||!station(o.position[axis]))
            fail('Level',at+'/rail','E_RANGE','rail endpoints and start must be valid stations')
        }
        if(b.liftMode==='vertical'){
          if(b.gesture!=='pushLift') fail('Level',at+'/liftMode','E_DEPENDENCY','vertical needs pushLift')
          if(b.lift!==undefined) fail('Level',at+'/lift','E_CONFLICT','vertical uses carryHeight')
        }
        if(b.gesture==='pushLift'){
          if(o.physics.type!=='dynamic') fail('Level',path+'/physics/type','E_DEPENDENCY','pushLift needs a dynamic body')
          if(o.physics.lockRotation) fail('Level',path+'/physics/lockRotation','E_CONFLICT','pushLift requires free rotation')
          if(o.physics.rotations?.includes(false)) fail('Level',path+'/physics/rotations','E_CONFLICT','pushLift requires free rotation')
          if(o.physics.translations?.[1]===false) fail('Level',path+'/physics/translations','E_CONFLICT','pushLift requires vertical motion')
          if(b.liftMode==='adaptive') fail('Level',at+'/liftMode','E_CONFLICT','pushLift cannot auto-lift')
          if(!b.canPush) fail('Level',at+'/canPush','E_DEPENDENCY','pushLift needs canPush')
          if(b.carryHeight===undefined) fail('Level',at+'/carryHeight','E_REQUIRED','pushLift needs carryHeight')
        }else{
          if(b.carryHeight!==undefined) fail('Level',at+'/carryHeight','E_DEPENDENCY','carryHeight requires pushLift')
          if(b.releaseSpeed!==undefined) fail('Level',at+'/releaseSpeed','E_DEPENDENCY','releaseSpeed requires pushLift')
        }
      }
      if (b.type==='drag' && b.maxPushForce!==undefined && !b.canPush)
        fail('Level',at+'/maxPushForce','E_DEPENDENCY','maxPushForce requires canPush')
      if (b.type==='drag' && b.liftMode==='adaptive' && o.physics.translations?.[1]===false)
        fail('Level',at+'/liftMode','E_CONFLICT','adaptive lift requires vertical motion')
      if (b.type === 'snap' && !drag) fail('Level',at+'/type','E_DEPENDENCY','snap requires drag')
      if(b.type==='snap'&&b.viaTop && b.aimHeight===undefined)
        fail('Level',at+'/viaTop','E_DEPENDENCY','viaTop requires an opening height')
      if(b.type==='snap'&&b.aimHeight!==undefined&&!o.behaviors?.some(d=>d.type==='drag'&&d.liftMode==='vertical'))
        fail('Level',at+'/aimHeight','E_DEPENDENCY','aimHeight requires vertical drag')
      if (b.type==='click' && b.action!=='toggle' && b.initial!==undefined) fail('Level',at+'/initial','E_DEPENDENCY','initial requires toggle')
      if (b.type==='click' && b.action==='toggle') toggleIds.add(o.id)
      if (b.type==='click' && b.action==='eliminate') o.tags?.forEach(tag=>eliminableTags.add(tag))
      if (b.type==='wander') {
        if(b.lastSpeed!==undefined&&!o.behaviors?.some(d=>d.type==='click'&&d.action==='eliminate'))
          fail('Level',at+'/lastSpeed','E_DEPENDENCY','lastSpeed requires click.eliminate')
        if (o.physics.type!=='kinematic') fail('Level',path+'/physics/type','E_DEPENDENCY','wander requires kinematic')
        if (b.min.some((v,k)=>v>b.max[k])) fail('Level',at+'/min','E_RANGE','min must not exceed max')
      }
    })
  })
  data.zones.forEach((z,i)=>register(z.id,'/zones/'+i))
  const objects = new Map(data.objects.map(o=>[o.id,o]))
  const tags = new Set(data.objects.flatMap(o=>o.tags??[]))
  const zones = new Set(data.zones.map(z=>z.id))
  const assisted=new Set<string>()
  function rule(c:Condition,path:string,negated=false,parent?:Condition,grandparent?:Condition) {
    if(c.type==='predicate'){
      resolvePredicate(c,path)
      use(key(c),'rule',path+'/id')
    } else component(c,'rule',path)
    if ('child' in c) rule(c.child,path+'/child',c.type==='not' ? !negated : negated,c,parent)
    if ('children' in c) c.children.forEach((child,i)=>rule(child,path+'/children/'+i,negated,c,parent))
    if ('target' in c && !objects.has(c.target)) fail('Level',path+'/target','E_REF',c.target)
    if(c.type==='angle'&&c.axis==='up'&&(c.value<0||c.value>180))
      fail('Level',path+'/value','E_RANGE','up requires a tilt from 0 to 180 degrees')
    if ('tag' in c && !tags.has(c.tag)) fail('Level',path+'/tag','E_TARGET',c.tag)
    if(c.type==='row'){
      const members=data.objects.filter(o=>o.tags?.includes(c.tag))
      if(members.length<2)fail('Level',path+'/tag','E_TARGET','row needs at least two members')
      if(members.some(o=>!o.size || o.physics.type!=='dynamic' || o.behaviors?.some(b=>b.type==='snap')))
        fail('Level',path+'/tag','E_CONFLICT','row requires sized dynamic members without anchors')
      if(c.assist && (negated||parent?.type!=='all'||grandparent!==data.winCondition||grandparent.type!=='hold'))
        fail('Level',path+'/assist','E_DEPENDENCY','alignment assist requires hold(all(...))')
      if(c.assist)for(const o of members){
        if(!o.behaviors?.some(b=>b.type==='drag'&&b.liftMode==='vertical'))
          fail('Level',path+'/assist','E_DEPENDENCY','alignment assist requires vertical drag')
        if(assisted.has(o.id))fail('Level',path+'/tag','E_CONFLICT','multiple alignment assists for '+o.id)
        assisted.add(o.id)
      }
    }
    if (c.type==='stack') {
      const floor=objects.get(c.floor)
      if (!floor) fail('Level',path+'/floor','E_REF',c.floor)
      const blocks=data.objects.filter(o=>o.tags?.includes(c.tag))
      if (blocks.length<2) fail('Level',path+'/tag','E_TARGET','stack needs at least two members')
      if (data.scene.gravity[1]>=0) fail('Level','/scene/gravity/1','E_DEPENDENCY','stack requires downward gravity')
      if (floor.physics.type!=='fixed') fail('Level',path+'/floor','E_DEPENDENCY','stack requires a fixed floor')
      const freeBlocks=new Set(blocks.filter(o=>o.behaviors?.some(b=>b.type==='drag' && b.gesture==='pushLift')))
      let dimensions:number[]|undefined
      for (const o of [floor,...blocks]) {
        const at='/objects/'+data.objects.indexOf(o)
        const {parts,collider,type,translations}=o.physics
        const geom=prefabs.get(o.prefab)!
        const shape=parts?.[0]??collider??{shape:geom.collider,size:o.size??geom.size}
        if ((parts && parts.length!==1) || shape.shape!=='box')
          fail('Level',at+'/physics','E_DEPENDENCY','stack requires a single box collider')
        if (o.rotation && (o.rotation[0]%360 || o.rotation[2]%360))
          fail('Level',at+'/rotation','E_RANGE','stack requires upright boxes')
        if (o===floor && !o.tags?.includes(c.tag)) continue
        // A passive member in a mixed group still has the legacy rotation default.
        if (freeBlocks.size && !freeBlocks.has(o) && !(o.physics.rotations?.every(Boolean) ?? o.physics.lockRotation===false))
          fail('Level',at+'/physics','E_CONFLICT','free stack requires every block to rotate')
        if (type!=='dynamic' || translations?.[1]===false || o.behaviors?.some(b=>b.type==='snap' && b.lock))
          fail('Level',at+'/physics','E_CONFLICT','stack requires dynamic blocks with free vertical motion and no locking')
        if (dimensions && shape.size.some((v,i)=>v!==dimensions![i]))
          fail('Level',at+'/physics','E_CONFLICT','stack blocks must have equal collider dimensions')
        dimensions=shape.size
      }
      if (negated || parent?.type!=='all' || grandparent?.type!=='hold')
        fail('Level',path,'E_DEPENDENCY','stack requires hold(all(...))')
      for (const kind of ['targetsValid','allReleased','still']) {
        if (!parent.children.some(s=>s.type===kind && 'tag' in s && s.tag===c.tag))
          fail('Level',path,'E_DEPENDENCY','missing '+kind+' for '+c.tag)
      }
    }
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
  for(const pkg of extensions){
    if(!active.has(key(pkg)))continue
    for(const ref of pkg.conflicts){
      if(active.has(ref))fail('Level','/winCondition','E_CONFLICT',key(pkg)+' conflicts with '+ref)
    }
  }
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
    let previousPoint=false
    items.forEach((step, i) => {
      const path = `${base}/${i}`
      if (step.target != null && !objects.has(step.target)) fail(name, path + '/target', 'E_REF', step.target)
      if (step.type === 'wait') return
      if(step.repeat && !previousPoint) fail(name,path+'/repeat','E_SEQUENCE','missing earlier press')
      if(step.type==='click'||step.type==='down')previousPoint=true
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
