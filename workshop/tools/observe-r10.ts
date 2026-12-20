import type {Level} from '../engine/types'

// Public structural checks only. No condition tree, derived progress or QA expectations.
function check(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_TRACE '+path+' missing or inconsistent raw observation')
}
const finite=Number.isFinite
const bool=(v:unknown)=>typeof v==='boolean'
const list=(v:unknown,n:number)=>Array.isArray(v)&&v.length===n
const vector=(v:any,n=3)=>list(v,n)&&v.every(finite)
const quat=(v:any)=>vector(v,4)&&Math.abs(Math.hypot(...v)-1)<1e-4

function measure(o:any,path:string,zones:Level['zones'],parts:number){
  for(const k of ['position','velocity','angularVelocity','rotation','size','worldCom'])
    check(vector(o[k]),path+'/'+k)
  for(const k of ['present','enabled','alive','on','dragging','locked','resetting','sleeping'])
    check(bool(o[k]),path+'/'+k)
  check(o.present&&finite(o.mass)&&o.mass>=0,path+'/mass')
  check(quat(o.orientation),path+'/orientation')
  check(o.resetting?vector(o.escapePosition):o.escapePosition===null,path+'/escapePosition')
  check(list(o.colliders,parts),path+'/colliders')
  for(const [i,c] of o.colliders.entries()){
    const p=path+'/colliders/'+i
    check(c?.index===i&&c.present===true&&bool(c.enabled)&&c.sensor===false,p)
    check(['ball','box','cylinder'].includes(c.shape)&&vector(c.size),p+'/shape')
    check(vector(c.position)&&quat(c.orientation)&&vector(c.offset)&&quat(c.localOrientation),p+'/pose')
  }
  check(list(o.zoneParts,zones.length),path+'/zoneParts')
  const hits:string[]=[]
  for(const [i,z] of zones.entries()){
    const row=o.zoneParts[i]
    check(list(row,parts)&&row.every(bool),path+'/zoneParts/'+z.id)
    if(row.some(Boolean))hits.push(z.id)
  }
  check(list(o.zones,hits.length)&&hits.every((id,i)=>id===o.zones[i]),path+'/zones')
}

function verifyFrames(frames:any[],level:Level,ids:string[],switches:Map<string,boolean>){
  const toggles:{tick:number,id:string,after:Record<string,boolean>}[]=[]
  for(const [tick,f] of frames.entries()){
    const p='/frames/'+tick
    check(f?.tick===tick&&finite(f.time)&&(!tick||frames[tick-1].time<=f.time),p+'/tick')
    check(Number.isSafeInteger(f.events)&&f.events>=0,p+'/events')
    check(list(f.objects,ids.length),p+'/objects')
    check(list(f.sensors,level.zones.length),p+'/sensors')
    for(const [i,z] of level.zones.entries()){
      const s=f.sensors[i]
      check(s?.id===z.id&&s.sensor===true&&s.enabled===true&&vector(s.center)&&vector(s.size)&&quat(s.orientation),
        p+'/sensors/'+z.id)
    }
    for(const [i,id] of ids.entries()){
      const o=f.objects[i],path=p+'/objects/'+id
      check(o?.id===id,path)
      measure(o,path,level.zones,level.objects[i]?.physics.parts?.length??1)
    }
    check(list(f.contacts,f.contactCount),p+'/contacts')
    for(const [i,c] of f.contacts.entries()){
      const path=p+'/contacts/'+i
      check(vector(c?.point)&&vector(c.normal)&&finite(c.gap)&&finite(c.solverGap)&&finite(c.pairGap),path)
      for(const side of ['from','to']){
        const part=c[side+'Part']
        check(Number.isSafeInteger(part)&&f.objects[ids.indexOf(c[side])]?.colliders[part]?.enabled,path+'/'+side)
      }
    }
    check(list(f.inputs,f.actionCount),p+'/inputs')
    for(const a of f.inputs){
      check(ids.includes(a?.id)&&typeof a.type==='string',p+'/inputs')
      if(a.type!=='toggle')continue
      check(switches.has(a.id),p+'/toggle/'+a.id)
      for(const [id,on] of switches){
        check(a.before?.[id]===on&&a.after?.[id]===(a.id===id?!on:on),p+'/toggle/'+id)
        switches.set(id,a.after[id])
      }
      toggles.push({tick,id:a.id,after:a.after})
    }
    for(const [id,on] of switches)check(f.objects[ids.indexOf(id)].on===on,p+'/objects/'+id+'/on')
  }
  return toggles
}

function verifyInput(input:any[],ids:string[],frames:any[],dispatch?:{type:string}[]){
  for(const [i,e] of input.entries()){
    const p='/input/'+i
    check(e?.seq===i+1&&Number.isSafeInteger(e.tick)&&frames[e.tick]?.time<=e.receivedAt&&
      (i===0||input[i-1].receivedAt<=e.receivedAt)&&finite(e.receivedAt)&&finite(e.time),p+'/time')
    check(Number.isInteger(e.pointerId)&&['mouse','touch','pen'].includes(e.pointerType)&&
      ['pointerdown','pointerup','pointermove','pointercancel','lostpointercapture'].includes(e.type),p+'/pointer')
    check(finite(e.x)&&finite(e.y)&&bool(e.visible),p+'/point')
    check(e.hitId===null?e.center===null&&!e.visible:ids.includes(e.hitId)&&vector(e.center,2),p+'/hitId')
    check(e.capturedId===null?e.captured===null:
      ids.includes(e.capturedId)&&vector(e.captured?.center,2)&&bool(e.captured.visible),p+'/captured')
  }
  if(dispatch){
    const sent=dispatch.filter(e=>e.type==='down'||e.type==='up')
    const received=input.filter(e=>e.type==='pointerdown'||e.type==='pointerup')
    check(received.length===sent.length&&sent.every((e,i)=>received[i].type==='pointer'+e.type),'/input/dispatch')
  }
}

export function verifyObservation(state:any,level:Level,dispatch?:{type:string}[]){
  const {raw,frames,draws,input}=state
  check(raw?.schemaVersion===1&&raw.id===level.id&&raw.revision===level.revision&&
    state.seed===level.seed&&state.dt===1/60,'/raw')
  const ids=level.objects.map(o=>o.id)
  if(!level.objects.some(o=>o.physics.type==='fixed'))ids.push('$base')
  check(list(raw.subjects,ids.length),'/raw/subjects')
  const switches=new Map<string,boolean>()
  for(const [i,id] of ids.entries()){
    const o=level.objects[i],s=raw.subjects[i]
    check(s?.id===id&&s.prefab===(o?.prefab??'box@1')&&
      JSON.stringify(s.tags)===JSON.stringify(o?.tags??[]),'/raw/subjects/'+id)
    const click=o?.behaviors?.find(b=>b.type==='click')
    if(click?.action==='toggle')switches.set(id,click.initial??false)
  }
  check(list(frames,state.tick+1)&&frames.length>0,'/frames')
  const toggles=verifyFrames(frames,level,ids,switches)
  check(list(input,raw.received),'/input')
  verifyInput(input,ids,frames,dispatch??state.dispatch)
  check(list(draws,state.rendered)&&draws.length>0&&draws[0]?.tick===0&&draws.at(-1)?.tick===state.tick,'/draws')
  const materialCount=new Map<string,number>()
  for(const [i,d] of draws.entries()){
    const p='/draws/'+i
    check(d?.seq===i+1&&Number.isInteger(d.tick)&&frames[d.tick]?.time<=d.time&&finite(d.time)&&
      (!i||draws[i-1].tick<=d.tick&&draws[i-1].time<=d.time),p+'/tick')
    check(Number.isInteger(d.received)&&d.received>=0&&d.received<=input.length&&
      (!i||draws[i-1].received<=d.received)&&(!d.received||input[d.received-1].receivedAt<=d.time)&&
      (!input[d.received]||d.time<=input[d.received].receivedAt),p+'/received')
    check(vector(d.projection?.matrix,16)&&[d.projection.left,d.projection.top,d.projection.width,d.projection.height].every(finite),p+'/projection')
    for(const id of ids){
      check(vector(d.screen?.[id],2)&&bool(d.visible?.[id]),p+'/screen/'+id)
      check(vector(d.scales?.[id]),p+'/scales/'+id)
    }
    for(const id of switches.keys()){
      const lamp=d.lamps?.[id],path=p+'/lamps/'+id
      check(bool(lamp?.on)&&bool(lamp.highlighted)&&vector(lamp.position)&&vector(lamp.scale),path)
      // A release may render before the next fixed step. Otherwise compare with that step.
      const pending=input[d.received-1]
      if(!pending||pending.tick<d.tick||pending.type!=='pointerup')
        check(lamp.on===frames[d.tick].objects[ids.indexOf(id)].on,path+'/on')
      const n=lamp.emissive?.length
      check(n>0&&vector(lamp.emissive,n)&&vector(lamp.colors,n)&&vector(lamp.intensity,n)&&
        (!i||materialCount.get(id)===n),path+'/emissive')
      materialCount.set(id,n)
      // Compare the actual material only once the temporary press highlight has ended.
      if(!lamp.highlighted)check(lamp.emissive.every((v:number)=>v===(lamp.on?0xffbc43:0))&&
        lamp.intensity.every((v:number)=>v>0),path+'/emissive')
    }
  }
  check(draws.at(-1).received===input.length,'/draws/received')
  let prior=0
  for(const {tick,id,after} of toggles){
    const up=input.find((e:any)=>e.seq>prior&&e.tick===tick-1&&e.type==='pointerup'&&e.capturedId===id&&e.hitId===id)
    const path='/frames/'+tick+'/toggle/'+id
    check(up&&input.some((e:any)=>e.seq>prior&&e.seq<up.seq&&e.pointerId===up.pointerId&&e.hitId===id&&e.type==='pointerdown'),path+'/input')
    prior=up.seq
    const first=draws.find((d:any)=>d.received>=up.seq)
    check(first&&[...switches.keys()].every(key=>!first.lamps[key].highlighted&&first.lamps[key].on===after[key]),
      path+'/firstDraw')
  }
}
