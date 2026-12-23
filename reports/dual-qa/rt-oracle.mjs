// Independent G01–G03 v6 oracle. Never import runtime logic or derive targets from a success tree.
import assert from 'node:assert/strict'
const eq=assert.deepEqual
const near=(n,max)=>n<=max+1e-14
const angles=o=>o.rotation.every(v=>near(Math.abs(((v%360)+540)%360-180),10))
const released=o=>o.present&&o.enabled&&o.alive&&!o.resetting&&!o.dragging
const norm=a=>Math.hypot(...a)
const distance=(o,b)=>norm(o.position.map((p,i)=>p-b[i]))
const books=['book-red','book-green','book-blue']
const booksAll=[...books,'pen-gold','pen-plum','mug']
const rails=['rock','crate','log']
const bees=['fly-left','fly-right']
function desk(o){
  const row=o.slice(0,3).sort((a,b)=>a.position[0]-b.position[0])
  const z=row.map(x=>x.position[2])
  if(!o.every(p=>released(p)&&norm(p.velocity)<=.05&&norm(p.angularVelocity)<=.1))return false
  if(!row.every(b=>angles(b)&&near(Math.abs(b.position[1]-.11),.04)))return false
  if(!near(Math.max(...z)-Math.min(...z),.22))return false
  for(let i=1;i<3;i++){
    const gap=row[i].position[0]-row[i-1].position[0]-1.35
    if(!near(-gap,.015)||!near(gap,.76))return false
  }
  const [x,,zq]=o[5].orientation
  return angles(o[3])&&angles(o[4])&&near(distance(o[3],[2.5,1.15,-2]),.06)&&near(distance(o[4],[3,1.15,-2]),.06)
    &&near(distance(o[5],[2.7,.55,.35]),.22)&&near(Math.cos(Math.PI/18),1-2*(x*x+zq*zq))
}
function clear(o){
  return o.every((p,i)=>released(p)&&Math.abs(p.position[0]-[3.28,.04,-1.04][i])<1e-5&&
    Math.abs(p.position[1]-.285)<1e-5&&Math.abs(p.position[2])<=1.845001&&Math.abs(p.position[2])-2.375/2>.6)
}
function insect(raw,f,objects,hit,logic){
  for(const a of f.inputs.filter(a=>a.type==='eliminate')){
    assert(bees.includes(a.id)&&!hit.has(a.id)&&f.tick>0,'invalid target')
    const prev=raw.frames[f.tick-1].objects.find(o=>o.id===a.id)
    assert(prev.alive&&prev.enabled&&prev.present&&!prev.resetting,'inactive target')
    if(!logic){
      const up=raw.input.find(e=>e.tick===f.tick-1&&e.type==='pointerup'&&e.hitId===a.id&&e.capturedId===a.id)
      assert(up&&raw.input.some(e=>e.type==='pointerdown'&&e.seq<up.seq&&e.pointerId===up.pointerId&&e.hitId===a.id&&e.visible),'unpaired hit')
    }
    hit.add(a.id)
  }
  for(const o of objects)eq(o.alive,!hit.has(o.id),'unexpected disappearance')
  return hit.size===2
}
export function oracle(key,raw,expectedSettlements,{logic=false}={}){
  const deskMode=key==='L01@6',rail=key==='L02@6',bee=key==='L03@6'
  assert(deskMode||rail||bee)
  const ids=deskMode?booksAll:rail?rails:bees,hits=new Set()
  let tick=null,streak=0
  assert(raw.frames.length>1)
  for(const [i,f] of raw.frames.entries()){
    eq(f.tick,i)
    const o=ids.map(id=>f.objects.find(p=>p.id===id))
    for(const p of o){
      assert(p&&p.present&&p.colliders.length>0)
      for(const name of ['position','velocity','angularVelocity','orientation','rotation'])
        assert(p[name].length===(name==='orientation'?4:3)&&p[name].every(Number.isFinite))
    }
    if(rail){
      eq(f.sensors.map(z=>z.id),['track'])
      const zone=f.sensors[0]
      eq(zone.center,[0,1,0])
      assert(zone.enabled&&Math.abs(zone.size[2]-1.2)<1e-6)
    }
    const ok=deskMode?desk(o):rail?clear(o):insect(raw,f,o,hits,logic)
    streak=i&&ok?streak+1:0
    if(streak>=(bee?1:30)&&tick===null)tick=i
  }
  const actual=raw.frames.find(f=>f.events>0)?.tick??null
  assert(actual===null||tick!==null&&actual>=tick,'T01 early settlement '+key+' expected '+tick+' observed '+actual)
  assert(tick===null||actual!==null&&actual<=tick+1,'T01 late settlement')
  for(const f of raw.frames)eq(f.events,+(actual!==null&&f.tick>=actual),'settlement count')
  eq(+(tick!==null),expectedSettlements,'unexpected oracle result')
  if(!logic){
    const history=raw.presentation.history
    eq(history.filter(h=>h.pageShown).length,expectedSettlements)
    if(tick!==null){
      assert(history.at(-1).pageShown&&history.every(v=>v.tick===actual))
      if(bee)eq([...new Set(raw.draws.map(x=>x.eliminated))],[0,1,2])
      if(rail){
        const last=history.at(-1)
        assert(last.bounds.min[0]>3.4&&last.elapsed>0&&last.elapsed<=5)
      }
    }
  }
  return {tick,actual,streak,hits:[...hits]}
}
