import type {Condition,Level,RuleObject} from '../engine/types'
import type {Detail} from '../capabilities/rules'
import type {bindView} from './stage'
import type {Sim} from '../engine/world'

type Item=Sim['items'][number]
export function drawSample(ui:ReturnType<typeof bindView>,switches:Item[],pressed:Item|undefined,
                           seq:number,tick:number,received:number){
  const {screen,visible,visuals,projection}=ui.observe!()
  const scales=Object.fromEntries(Object.entries(visuals).map(([id,v])=>[id,v.scale]))
  const lamps=Object.fromEntries(switches.map(o=>[o.s.id,{...visuals[o.s.id],on:o.on,
    highlighted:o.dragging||pressed===o}]))
  return {seq,tick,time:performance.now(),received,lamps,projection,screen,visible,scales}
}

// Development diagnostics describe the engine's last evaluation. Independent
// acceptance must recompute from raw frames, not trust these derived fields.
export function blockers(level:Level,detail:Detail|null,objects:RuleObject[]){
  const issues:{path:string,type:string,reason?:string,ids:string[],actual:unknown,expected:unknown,
    tag?:string,zone?:string,axis?:string,anchor?:number[],countedIds?:string[]}[]=[]
  function visit(d:Detail,node:Condition,path:string){
    if(d.ok)return
    // Release and invalid are runtime guards. They don't add a level path.
    const guard=d.type==='release'||d.type==='invalid'
    if(!guard&&d.children?.some(c=>!c.ok)){
      if('children' in node){
        d.children.forEach((child,i)=>visit(child,node.children[i],path+'/children/'+i))
        return
      }
      if('child' in node){
        visit(d.children[0],node.child,path+'/child')
        return
      }
    }
    let ids:string[]=[],countedIds:string[]|undefined
    if(d.type==='release'||d.type==='allReleased'||d.type==='targetsValid')ids=d.actual as string[]
    else if(d.type==='invalid')ids=[String(d.actual)]
    else if(d.target)ids=[d.target]
    else if(d.tag){
      const tag=d.tag
      const group=new Set(level.objects.filter(o=>o.tags?.includes(tag)).map(o=>o.id))
      const members=objects.filter(o=>group.has(o.id))
      ids=members.map(o=>o.id)
      if(node.type==='countInZone')countedIds=members.filter(o=>o.alive&&o.zones.includes(node.zone)).map(o=>o.id)
      if(node.type==='eliminated')countedIds=members.filter(o=>!o.alive).map(o=>o.id)
    }
    if(!guard&&node.type==='not'){
      const affected=new Set<string>()
      function collect(c:Condition){
        if('target' in c)affected.add(c.target)
        if('tag' in c)for(const o of level.objects)if(o.tags?.includes(c.tag))affected.add(o.id)
        if('child' in c)collect(c.child)
        if('children' in c)c.children.forEach(collect)
      }
      collect(node.child)
      ids=[...affected]
    }
    issues.push({path:guard?'/'+d.type:path,type:d.type,reason:d.reason,ids,
      actual:d.actual,expected:d.expected,tag:d.tag,countedIds,
      ...(!guard&&node.type==='not'?{negated:node.child}:{}),
      ...(!guard&&node.type==='compare'?{property:node.property,op:node.op}:{}),
      ...(!guard&&node.type==='countInZone'?{zone:node.zone}:{}),
      ...(!guard&&node.type==='angle'?{axis:node.axis,targetDegrees:node.value}:{}),
      ...(!guard&&node.type==='at'?{anchor:node.position}:{})})
    if(d.type==='release'&&d.children?.length)visit(d.children[0],node,path)
  }
  if(detail)visit(detail,level.winCondition,'/winCondition')
  return issues
}

// Measure foreground requestAnimationFrame cadence, not GPU presentation.
// The first frame after a pause begins a new interval. Ignore manual steps.
export function diagnostics(level:Level,startedAt:number){
  const windowSize=120
  const intervalsMs:number[]=[],stepsPerFrame:number[]=[]
  let prior:number|undefined
  return {
    pause(){prior=undefined},
    frame(now:number,steps:number){
      if(prior!==undefined&&now>prior){
        intervalsMs.push(now-prior)
        stepsPerFrame.push(steps)
        if(intervalsMs.length>windowSize){intervalsMs.shift();stepsPerFrame.shift()}
      }
      prior=now
    },
    read(detail:Detail|null,objects:RuleObject[],readyAt?:number){
      const sorted=intervalsMs.slice().sort((a,b)=>a-b)
      const count=intervalsMs.length
      return {
        version:1,id:level.id,revision:level.revision,
        units:{position:'m',velocity:'m/s',rotation:'deg',angularVelocity:'rad/s',screen:'CSS px',
          time:'ms',dt:'s',hold:'ticks',orientation:'quaternion xyzw'},
        evaluated:!!detail,blockers:blockers(level,detail,objects),
        performance:{windowSize,intervalsMs,stepsPerFrame,
          readyMs:readyAt===undefined?null:readyAt-startedAt,
          meanFps:count?count*1000/intervalsMs.reduce((a,b)=>a+b):null,
          p95Ms:count?sorted[Math.ceil(count*.95)-1]:null}
      }
    }
  }
}
