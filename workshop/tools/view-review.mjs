// Reproduce the camera review with native input, without setting a runtime pose.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir='evidence/view-review-'+Date.now()
mkdirSync(dir,{recursive:true})
console.log(dir)
import {chromium} from 'playwright'
import {once} from 'node:events'
import {preview} from './serve.mjs'
const server=preview('dist-test')
await once(server,'listening')
const b=await chromium.launch({channel:'msedge'})
try {
const p=await b.newPage({viewport:{width:1280,height:720},deviceScaleFactor:2})
const m=p.mouse, wait=t=>p.waitForTimeout(t)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
async function load(id='interaction&v=3'){
 await p.goto('http://127.0.0.1:'+server.address().port+'/?id='+id)
 await p.waitForSelector('canvas[data-ready]',{timeout:8000})
 await wait(230)
}
async function state(id='cube-1'){
 return p.evaluate(id=>{const {screen,orbit,gesture,guide,grab,frames,projection,carryHeight,supports}=window.observe(),o=frames.at(-1).objects.find(o=>o.id===id)
 return {guide,orbit,gesture,carryHeight,hit:grab?.screen,at:screen[id],pos:o.position,locked:o.locked,projection,below:supports[id],resets:frames.filter(f=>f.inputs.some(i=>i.type==='reset')).length}},id)
}
async function turn(dx,dy){if(!dx&&!dy)return;let a=dx<0?1200:50
await m.move(a,240);await m.down();await m.move(a+dx,240+dy,{steps:5});await m.up();await wait(80)}
async function grab(id='cube-1'){let s=await state(id);await m.move(...s.at);await m.down();await wait(820);return s}
const round=ns=>ns?.map(n=>+n.toFixed(3))
const project=({matrix:m,width,height,left=0,top=0},[x,y,z])=>{let r=i=>x*m[i]+y*m[i+4]+z*m[i+8]+m[i+12];return [left+width*(1+r(0)/r(3))/2,top+height*(1-r(1)/r(3))/2]}

const metrics=[]
function save(label,data){
  metrics.push({label,...data})
  writeFileSync(dir+'/results.json',JSON.stringify(metrics,null,2))
}
const dist=(s,t)=>Math.hypot(s.pos[0]-t.pos[0],s.pos[2]-t.pos[2])
const idle=s=>assert(s.gesture==='idle'&&!s.guide&&s.resets===0)
const approx=(x,y,t=.01)=>assert(Math.abs(x-y)<=t,x+' expected '+y)
for(const dx of [0,140.625,281.25,421.875,562.5,-421.875,-281.25,-140.625]){
  await load()
  await turn(dx,60)
  if(dx)await m.wheel(0,dx>0?-535:535)
  await wait(130)
  const a=await grab(),h=await state(),[x,y]=a.at
  assert(h.guide&&h.gesture==='carry')
  approx(dist(a,h),0)
  await m.move(x+18,y-12,{steps:8})
  await wait(150)
  const j=await state(),theta=a.orbit.yaw*Math.PI/180,phi=a.orbit.pitch*Math.PI/180
  const size=Math.min(1280/9.45,464/6.6,720/9.8)*a.orbit.zoom
  const u=18/size,v=-12/size/Math.sin(phi)
  const ex=Math.cos(theta)*u+Math.sin(theta)*v,ez=-Math.sin(theta)*u+Math.cos(theta)*v
  const error=Math.hypot(j.pos[0]-h.pos[0]-ex,j.pos[2]-h.pos[2]-ez)
  const pointer=Math.hypot(j.guide.pointer[0]-x-18,j.guide.pointer[1]-y+12)
  save('drag',{orbit:a.orbit,error,pointer,y:j.pos[1]})
  approx(error,0)
  approx(j.pos[1],h.pos[1])
  approx(pointer,0,2)
  await m.up()
}
assert.equal(new Set(metrics.map(a=>a.orbit.yaw)).size,8)
console.log('directions OK')
for(const [dx,dy] of [[0,0],[0,-100],[0,170],[-281.25,-100],[281.25,-100],[562.5,-100]]){
  await load()
  await turn(dx,dy)
  const a=await grab(),h=await state()
  await m.wheel(0,125)
  await wait(160)
  const j=await state()
  await m.up()
  await wait(1000)
  const d=await state()
  save('hold',{orbit:a.orbit,initial:a.pos,lift:h.pos,wheel:j.pos,end:d.pos})
  approx(h.pos[1],2.235)
  approx(dist(a,h),0)
  approx(dist(j,h),0)
  assert(j.pos[1]<h.pos[1])
  approx(dist(d,a),0,.02)
  idle(d)
}
console.log('lift, wheel, release OK')
await load()
await turn(0,-100)
const edge=await grab()
for(const d of [0,10,20,40,65,40,0,-90,-125]){
  await m.move(edge.at[0],edge.at[1]+d,{steps:5})
  await wait(100)
  const h=await state()
  save('edge',{d,pos:h.pos,resets:h.resets})
  assert.equal(h.gesture,'carry')
  approx(h.pos[1],2.235)
}
await m.up()
await load()
await turn(170,20)
const a=await grab()
await p.setViewportSize({width:1000,height:720})
await wait(170)
const h=await state()
await m.up()
await wait(900)
const d=await state()
save('resize',{initial:a.pos,cancel:h.pos,final:d.pos})
idle(h);idle(d)
approx(dist(a,h),0)
approx(dist(a,d),0,.02)
await p.setViewportSize({width:1280,height:720})
console.log('edge, resize OK')
// The red printed dot is visible artwork. Do not read the solution, snap
// tolerance or the level's carrying height to compute the pointer target.
const art=JSON.parse(readFileSync('../production/levels/L01/4/art.json'))
const dot=art.models.flatMap(o=>o.bind?[]:o.parts).find(v=>v.shape==='ball'&&v.color==='#D74C49'&&v.size[0]>.4)
for(const [dx,dy] of [[0,-120],[0,0],[0,170],[140,45],[-281.25,45],[562.5,45]]){
  await load('L01&v=4')
  await turn(dx,dy)
  const id='book-red',s=await grab(id),aim=project(s.projection,dot.at)
  await m.move(...aim,{steps:34})
  await wait(200)
  const hover=await state(id)
  if(dy===-120)await p.screenshot({path:dir+'/red.png'})
  await m.up()
  await wait(330)
  const placed=await state(id)
  save('red',{orbit:s.orbit,aim,preview:hover.guide?.state,pos:hover.pos,locked:placed.locked})
  assert.equal(hover.guide?.state,'snap')
  assert(placed.locked)
}
console.log('visible targets OK')
const hole=art.models.flatMap(o=>o.bind?[]:o.parts).find(v=>v.shape==='cylinder'&&v.color==='#4D4145')
for(const [dx,dy] of [[0,-120],[0,0],[562.5,-120],[-281.25,-120],[281.25,-120]]){
  await load('L01&v=4')
  await turn(dx,dy)
  const id='pen-gold',s=await grab(id),aim=project(s.projection,hole.at)
  await m.move(...aim,{steps:36})
  await wait(160)
  const hover=await state(id)
  if(!dx&&dy===-120)await p.screenshot({path:dir+'/opening.png'})
  await m.up()
  await wait(300)
  const placed=await state(id)
  save('opening',{orbit:s.orbit,aim,preview:hover.guide?.state,pos:hover.pos,locked:placed.locked,resets:placed.resets})
  assert.equal(hover.guide?.state,'snap')
  assert(placed.locked)
  idle(placed)
}
console.log('raised opening OK')
const plumHole=art.models.flatMap(o=>o.bind?[]:o.parts).find(v=>v.color==='#4D4145'&&v.at[0]>hole.at[0])
for(const offset of [.55,.85]){
  await load('L01&v=4')
  await turn(281.25,-120)
  const id='pen-plum',s=await state(id)
  assert.equal(s.orbit.yaw,-90)
  await m.move(...project(s.projection,[s.pos[0]-.9848*offset,s.pos[1],s.pos[2]-.17365*offset]))
  await m.down()
  await wait(820)
  assert.equal((await state(id)).guide?.id,id)
  await m.move(...project(s.projection,plumHole.at),{steps:40})
  await wait(160)
  const hover=await state(id)
  await m.up()
  await wait(300)
  const placed=await state(id)
  save('offCenter',{offset,orbit:s.orbit,preview:hover.guide?.state,pos:hover.pos,locked:placed.locked,resets:placed.resets})
  assert.equal(hover.guide?.state,'snap')
  assert(placed.locked)
  idle(placed)
}
console.log('off-center opening OK')
assert.deepEqual(errors,[])
}finally{await b.close();server.close()}
