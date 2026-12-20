import type {Comparison, Condition, Level, RuleObject, SupportContact, XYZ} from '../engine/types'
import {inspectStack} from './stack'
import {inspectRow} from './row'
import {atMost} from './geometry'
import {outside} from '../engine/bounds'
import {resolvePredicate} from '../contracts/validate'

export type Detail = {
  type: Condition['type'] | 'invalid' | 'release'
  ok: boolean
  actual: unknown
  expected: unknown
  reason?: string
  children?: Detail[]
  target?: string
  tag?: string
  aligned?: string[]
}

const axis = {x:0, y:1, z:2}
const magnitude = (v:XYZ) => Math.hypot(...v)
// Y component of local +Y after the same XYZ rotation as the simulation.
// This stays invariant across equivalent Euler representations at ±90° yaw.
function tilt(rotation:XYZ){
  const [x,y,z]=rotation.map(v=>v*Math.PI/180)
  const dot=Math.cos(x)*Math.cos(z)-Math.sin(x)*Math.sin(y)*Math.sin(z)
  return Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI
}
const ticksFor = (seconds:number) => {
  // e.g. 4.15 * 60 rounds to 249.00000000000003. Test the integer step in seconds.
  const floor = Math.floor(seconds * 60)
  return floor / 60 >= seconds ? floor : floor + 1
}

export function matches(actual:number | boolean, rule:Comparison): boolean {
  const {value, op} = rule
  if (op === '==') return actual === value
  if (op === '!=') return actual !== value
  if (typeof actual !== 'number') return false
  if (op === 'between') return Array.isArray(value) && actual >= value[0] && actual <= value[1]
  if (typeof value !== 'number') return false
  switch (op) {
    case '<': return actual < value
    case '<=': return actual <= value
    case '>': return actual > value
    case '>=': return actual >= value
    case 'approx': return rule.tolerance !== undefined && atMost(Math.abs(actual - value),rule.tolerance)
  }
}

/** One instance per play. Step only after physics and recovery, never on a render or pause. */
export class RuleEngine {
  readonly ticks: number
  events = 0
  elapsed = 0
  detail: Detail | null = null
  private readonly timers = new Map<string, number>()
  private readonly ids = new Set<string>()
  private readonly widths = new Map<string,number>()
  private readonly targets = new Set<string>()
  private readonly groups = new Map<string, Set<string>>()
  private readonly predicates = new Map<Condition,ReturnType<typeof resolvePredicate>>()
  private readonly freeGroups = new Set<string>()
  private readonly root: Condition
  readonly needsContacts:boolean

  constructor(level:Level) {
    this.root = level.winCondition
    this.ticks = this.root.type === 'hold' ? ticksFor(this.root.seconds) : 1
    for (const spec of level.objects) {
      this.ids.add(spec.id)
      if(spec.size)this.widths.set(spec.id,spec.size[0])
      for (const tag of spec.tags ?? []) {
        if (!this.groups.has(tag)) this.groups.set(tag, new Set())
        this.groups.get(tag)!.add(spec.id)
        if(spec.behaviors?.some(b=>b.type==='drag' && b.gesture==='pushLift')) this.freeGroups.add(tag)
      }
    }
    // Resolve every branch once. Missing targets must never turn into a success under NOT.
    let needsContacts=false
    const bind = (node:Condition,path:string) => {
      if(node.type==='predicate')this.predicates.set(node,resolvePredicate(node,path))
      else if(node.version!==undefined && node.version!==1)throw Error('未知规则版本 '+node.type+'@'+node.version)
      if (node.type==='stack') {
        if (!this.ids.has(node.floor)) throw Error('缺少支撑面 '+node.floor)
        needsContacts=true
      }
      if ('target' in node) {
        if (!this.ids.has(node.target)) throw Error('缺少目标 '+node.target)
        this.targets.add(node.target)
      }
      if ('tag' in node) {
        const ids = this.groups.get(node.tag)
        if (!ids?.size) throw Error('缺少目标标签 '+node.tag)
        for (const id of ids) this.targets.add(id)
      }
      if ('children' in node) {
        if (!node.children.length) throw Error('条件组不能为空')
        node.children.forEach((child,i)=>bind(child,path+'/children/'+i))
      }
      if ('child' in node) bind(node.child,path+'/child')
    }
    bind(this.root,'/winCondition')
    this.needsContacts=needsContacts
  }

  /** A press and release can occur between consecutive fixed-step snapshots. */
  interrupt() {
    if (this.events) return
    this.timers.clear()
    this.elapsed = 0
    this.detail = null
  }

  step(objects:RuleObject[], contacts?:readonly SupportContact[]): 0 | 1 {
    return this.evaluate(objects,true,contacts)
  }

  /** A discrete input can break an active timer, but never advances time or emits success. */
  recheck(objects:RuleObject[], contacts?:readonly SupportContact[]) {
    if (this.timers.size) this.evaluate(objects,false,contacts)
  }

  private evaluate(objects:RuleObject[], advance:boolean,contacts?:readonly SupportContact[]): 0 | 1 {
    if (this.events) return 0
    const detail = this.inspect(objects,contacts,advance?'step':'recheck')
    if (detail.type==='invalid') this.interrupt()
    this.detail = detail
    const root = detail.type==='release' ? detail.children![0] : detail
    this.elapsed = this.timers.get('') ?? Number(root.ok)
    if (!advance || !detail.ok) return 0
    this.events = 1
    return 1
  }

  /** For a render between inputs and the next fixed step. No changes to clocks or evidence. */
  preview(objects:RuleObject[],contacts?:readonly SupportContact[]):Detail {
    return this.inspect(objects,contacts,'preview')
  }

  private inspect(objects:RuleObject[], contacts:readonly SupportContact[]|undefined, mode:'step'|'recheck'|'preview'):Detail {
    const block = (id:string,reason:string):Detail =>
      ({type:'invalid', ok:false, actual:id, expected:'有效且在世界内', reason})
    if (this.needsContacts && !contacts) return block('stack','缺少接触快照')
    const byId = new Map<string, RuleObject>()
    for (const o of objects) {
      if (byId.has(o.id)) return block(o.id, '重复对象')
      byId.set(o.id, o)
      if (![o.position,o.rotation,o.velocity,o.angularVelocity].every(v => Array.isArray(v) && v.length === 3 &&
        Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2])))
        return block(o.id, '物理状态异常')
      if (this.targets.has(o.id) && outside(o.position)) return block(o.id, '目标越界')
      // Eliminated objects stay in the snapshot with alive=false. Merely disabling a body never counts.
      if (o.resetting || (o.alive && !o.enabled)) return block(o.id, '目标禁用或复位中')
    }
    for (const id of this.ids) if (!byId.has(id)) return block(id, '缺少初始对象')

    const held = objects.filter(o => o.dragging)
    const inspect = (node:Condition, path:string): Detail => {
      const result = (ok:boolean, actual:unknown, expected:unknown, reason:string, children?:Detail[]):Detail => ({
        type:node.type, ok, actual, expected,
        ...('target' in node ? {target:node.target} : {}),
        ...('tag' in node ? {tag:node.tag} : {}),
        ...(ok ? {} : {reason}), ...(children ? {children} : {})
      })
      const compare = (value:number|boolean, rule:Comparison) =>
        result(matches(value,rule), value, {op:rule.op,value:rule.value,tolerance:rule.tolerance}, '实测值不满足比较条件')
      switch (node.type) {
        case 'predicate': {
          const {ok,actual,expected}=this.predicates.get(node)!(byId.get(node.target)!)
          return result(ok,actual,expected,'目标状态不满足 '+expected.ref)
        }
        case 'all':
        case 'any': {
          // Every sibling advances on the same snapshot, even if an earlier branch is false.
          const children = node.children.map((c,i) => inspect(c, path+'/'+i))
          const actual = children.filter(c => c.ok).length
          const required = node.type === 'all' ? children.length : 1
          return result(actual >= required, actual, required, '满足的条件数不足', children)
        }
        case 'not': {
          const child = inspect(node.child,path+'/0')
          return result(!child.ok,child.ok,false,'排除条件仍成立',[child])
        }
        case 'hold': {
          const child = inspect(node.child,path+'/0')
          const ticks = ticksFor(node.seconds)
          const elapsed = child.ok && held.length === 0 ? Math.min(ticks, (this.timers.get(path) ?? 0) + Number(mode==='step')) : 0
          if(mode!=='preview')this.timers.set(path,elapsed)
          return result(elapsed >= ticks, elapsed, ticks, child.ok ? '连续物理步数不足' : '条件中断，计时清零',[child])
        }
        case 'at': {
          const o = byId.get(node.target)!
          // An exact assignment of a decimal anchor comes back from Rapier as float32.
          // Collapse only that exact representation, keeping the configured tolerance elsewhere.
          const distance = Math.hypot(...o.position.map((v,i) => v===Math.fround(node.position[i]) ? 0 : v-node.position[i]))
          return result(o.alive && atMost(distance,node.tolerance), distance, node.tolerance, '目标未到达锚点')
        }
        case 'angle': {
          const o = byId.get(node.target)!
          const actual=node.axis==='up'?tilt(o.rotation):o.rotation[axis[node.axis]]
          const delta = Math.abs(actual - node.value) % 360
          const error = Math.min(delta,360-delta)
          // acos(cos(10°)) in degrees can exceed the inclusive limit by 1e-14.
          const limit=node.tolerance+(node.axis==='up'?1e-10:0)
          return result(o.alive && error <= limit, error, node.tolerance, '最短角差超过容差')
        }
        case 'compare': {
          const o = byId.get(node.target)!
          const p = node.property
          const actual = p === 'speed' ? magnitude(o.velocity) : p === 'angularSpeed' ? magnitude(o.angularVelocity)
            : (p === 'x' || p === 'y' || p === 'z') ? o.position[axis[p]] : o[p]
          return {...compare(actual,node), expected:{property:p,op:node.op,value:node.value,tolerance:node.tolerance}}
        }
        default: {
          const targets = Array.from(this.groups.get(node.tag)!, id => byId.get(id)!)
          switch (node.type) {
            case 'row': {
              const aligned=inspectRow(node,targets,this.widths)
              return {...result(aligned.length===targets.length,aligned.length,targets.length,'物体尚未摆正并排成一行'),aligned}
            }
            case 'stack': {
              const stack=inspectStack(byId.get(node.floor)!,targets,contacts!,this.freeGroups.has(node.tag))
              const reason=stack.unsupported ? '组合重心投影越出支撑面' : '实体支撑链不完整'
              return result(stack.ok,stack,{links:targets.length,minHeightRatio:targets.length-.2},reason)
            }
            case 'targetsValid': {
              const invalid = targets.filter(o => !o.alive || !o.enabled || outside(o.position)).map(o => o.id)
              return result(targets.length > 0 && !invalid.length, invalid, [], '存在无效目标')
            }
            case 'allReleased': {
              const held = targets.filter(o => o.dragging).map(o => o.id)
              return result(!held.length,held,[],'仍有目标被拖动')
            }
            case 'still': {
              const linear = node.linear ?? 0.05, angular = node.angular ?? 0.1
              const speeds = targets.map(o => ({id:o.id,linear:magnitude(o.velocity),angular:magnitude(o.angularVelocity)}))
              return result(speeds.every((s,i) => targets[i].alive && atMost(s.linear,linear) && atMost(s.angular,angular)),
                speeds,{linear,angular},'目标无效或速度超过静止阈值')
            }
            case 'countInZone':
              return compare(targets.filter(o => o.alive && o.zones.includes(node.zone)).length, node)
            case 'eliminated':
              return compare(targets.filter(o => !o.alive).length, node)
          }
        }
      }
    }
    const detail = inspect(this.root,'')
    return held.length
      ? {type:'release',ok:false,actual:held.map(o=>o.id),expected:[],reason:'请松手',children:[detail]}
      : detail
  }
}
