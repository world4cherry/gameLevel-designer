// Read-only proofs for the three revision-6 camera samples. No player picker,
// rule evaluator, progress text or future pose prediction is used here.
import assert from 'node:assert/strict'

const near=(e,xy)=>Math.hypot(e.x-xy[0],e.y-xy[1])<.001

export function movementProof({id,touch,steps,actions,inputs},received,input){
  assert.equal(received,input.length,'receipt count')
  assert.deepEqual(actions.map(a=>a.step),steps.filter(s=>s.type!=='wait'),'action sequence')
  for(const [i,e] of input.entries()){
    assert.equal(e.seq,i+1,'receipt sequence')
    assert.equal(e.pointerType,touch?'touch':'mouse')
    assert(Number.isSafeInteger(e.tick)&&e.tick>=(i?input[i-1].tick:0),'receipt tick')
    assert(['pointerdown','pointerup','pointermove'].includes(e.type),'unexpected input '+e.type)
  }
  if(id==='L03'){
    assert(!input.some(e=>e.type==='pointermove'),'tap moved')
    return []
  }

  // A browser may coalesce moves. For each individual segment require an
  // ordered subsequence of the sent points, always including its endpoint.
  // The captured item can differ from the surface under the pointer.
  const points=inputs.filter(s=>s.type==='Move'||s.type==='move').map(s=>touch?s.points[0]:s.xy)
  const segments=[]
  let next=0,sent=0,press,target,end
  for(const a of actions){
    if(a.step.type==='down'){
      press=input[next++]
      target=a.step.target
      assert(press?.type==='pointerdown'&&press.hitId===target&&near(press,a.at),'press '+target)
      end=a.at
    }else if(a.step.type==='move'){
      const from=next,begin=sent
      assert(press&&Math.hypot(a.end[0]-end[0],a.end[1]-end[1])>.001,'empty move '+target)
      while(input[next]?.type==='pointermove'){
        const e=input[next++]
        assert.equal(e.pointerId,press.pointerId,'move pointer '+target)
        assert.equal(e.capturedId,target,'move capture '+target)
        assert.equal(e.gesture,id==='L01'?'carry':'drag','move gesture '+target)
        while(sent<points.length&&!near(e,points[sent])){
          assert(!near({x:points[sent][0],y:points[sent][1]},a.end),'missing endpoint '+target)
          sent++
        }
        assert(sent<points.length,'move outside dispatched path '+target)
        sent++
        if(near(e,a.end))break
      }
      assert(next>from&&near(input[next-1],a.end),'missing move or endpoint '+target)
      end=a.end
      segments.push({target,sent:sent-begin,received:next-from,first:input[from].seq,
        last:input[next-1].seq,end:[input[next-1].x,input[next-1].y]})
    }else{
      assert.equal(a.step.type,'up')
      const up=input[next++]
      assert(press&&up?.type==='pointerup'&&up.pointerId===press.pointerId&&
        up.capturedId===target&&near(up,end),'release '+target)
      press=undefined
    }
  }
  assert.equal(sent,points.length,'unverified dispatched moves')
  assert.equal(next,input.length,'extra received input')
  assert.equal(segments.length,steps.filter(s=>s.type==='move').length)
  return segments
}

const books=['book-red','book-green','book-blue']
const anchors={'pen-gold':[2.5,1.15,-2],'pen-plum':[3,1.15,-2],mug:[2.7,.55,.35]}
const targets={L01:[...books,...Object.keys(anchors)],L02:['rock','crate','log'],L03:['fly-left','fly-right']}
const upright=o=>o.rotation.every(x=>Math.abs(x-360*Math.round(x/360))<=10)

function desk(objects){
  for(const o of objects){
    assert(Math.hypot(...o.velocity)<=.05&&Math.hypot(...o.angularVelocity)<=.1,'moving '+o.id)
    assert(upright(o),'tilted '+o.id)
    if(books.includes(o.id)){
      assert(Math.abs(o.position[1]-.11)<=.04,'book height '+o.id)
    }else{
      const error=Math.hypot(...o.position.map((v,k)=>v-anchors[o.id][k]))
      assert(o.locked&&error<=(o.id==='mug'?.22:.06),'unplaced '+o.id)
    }
  }
  const row=objects.filter(o=>books.includes(o.id)).sort((a,b)=>a.position[0]-b.position[0])
  const z=row.map(o=>o.position[2])
  assert(Math.max(...z)-Math.min(...z)<=.22,'books not aligned')
  for(let i=1;i<row.length;i++){
    const gap=row[i].position[0]-row[i-1].position[0]-1.35
    assert(gap>=-.015&&gap<=.76,'book gap')
  }
}

export function firstWinProof(id,input,frames,tick){
  const last=input.at(-1),duration=id==='L03'?1:30
  assert(last?.type==='pointerup'&&tick>=last.tick+duration,'settled before final release and hold')
  assert.equal(frames.length,duration,'incomplete settlement window')
  for(const [i,f] of frames.entries()){
    assert.equal(f.tick,tick-duration+1+i,'noncontiguous settlement window')
    assert.equal(f.events,Number(f.tick===tick),'unexpected settlement')
    const objects=targets[id].map(name=>{
      const matches=f.objects.filter(o=>o.id===name)
      assert.equal(matches.length,1,'missing or duplicate '+name)
      const [o]=matches
      assert(o.alive===(id!=='L03')&&o.enabled===(id!=='L03')&&
        o.dragging===false&&o.resetting===false,'invalid state '+name)
      return o
    })
    if(id==='L01')desk(objects)
    if(id==='L02'){
      assert.equal(f.inZone,0)
      // All three rail obstacles have a 2.375 m Z extent. The track spans
      // [-.6,.6]. Check their nearer faces independently of the zone count.
      for(const o of objects)assert(Math.abs(o.position[2])-2.375/2>.6,'track blocked '+o.id)
    }
  }
  return {release:last.tick,from:frames[0].tick,tick,duration,targets:targets[id]}
}
