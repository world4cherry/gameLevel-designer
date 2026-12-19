// Local experience candidates. Only public level and art data are copied.
// Run with node --import tsx tools/m1-review.mjs from workshop/.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {validate} from '../contracts/validate.ts'
import {validateArt} from '../contracts/art.ts'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {yard} from './rail-yard.mjs'

const fixed=(id,position,size)=>({id,position,size,prefab:'box@1',physics:{type:'fixed'}})
const part=(size,offset)=>({shape:'box',size,offset})

function desk(level,art){
  level.scene.task='三本书横排对齐，顺序不限。长按拿起，笔入筒，杯放垫。'
  const books=level.objects.filter(o=>o.tags.includes('book'))
  const ids=new Set(books.map(o=>o.id))
  for(const o of books)o.behaviors=o.behaviors.filter(b=>b.type!=='snap')
  const all=level.winCondition.child
  all.children=all.children.filter(c=>!ids.has(c.target)&&!(c.target==='mug'&&c.type==='angle'))
  all.children.push({type:'angle',target:'mug',axis:'up',value:0,tolerance:10})
  all.children.find(c=>c.target==='mug'&&c.type==='at').tolerance=.22
  all.children.push({type:'row',tag:'book',centerY:.11,tolerance:.22,angle:10,maxGap:.76,assist:.48})
  // Remove the three matching mats, leaving the table grain and the coaster.
  const parts=art.models[0].parts
  assert.deepEqual([parts[91].at,parts[143].at],[[-2.85,.019,-2],[2.7,.028,.35]])
  parts.splice(91,52)
  for(const o of level.objects.filter(o=>o.tags.includes('pen'))){
    o.behaviors.find(b=>b.type==='drag').carryHeight=2.22
    Object.assign(o.behaviors.find(b=>b.type==='snap'),{heightTolerance:1.55,viaTop:true})
  }
  const holder=fixed('holder',[2.75,.48,-2],[1.29,.96,.824])
  holder.physics.material='plastic'
  holder.physics.parts=[
    part([1.29,.08,.824],[0,-.44,0]),
    ...[-1,1].map(d=>part([1.29,.88,.23],[0,.04,d*.297])),
    ...[-1,1].map(d=>part([.22,.88,.364],[d*.535,.04,0])),
    part([.15,.88,.364],[0,.04,0])
  ]
  level.objects.push(fixed('desktop',[0,-.25,0],[8,.5,7]),holder)
  // The two insertion channels remain open from above.
  const plant=fixed('pot',[3.61,.23,-3.18],[.62,.46,.62])
  plant.physics.collider={shape:'cylinder',size:plant.size}
  level.objects.push(plant)
}
function railway(level,art){
  level.scene.task='从缺口移出三件障碍。长按拿起，滚轮或第二指调高可越过挡栏。'
  const scenery=art.models[0].parts
  // Opposite openings. Neither the train nor the sensor is obstructed.
  for(const [index,x,z,width] of [[1,-2.08,-1.42,3.32],[2,1.82,1.42,3.76],[3,-2.7,1.42,2.08],[4,2.625,-1.42,1.45]]){
    const block=fixed('barrier-'+index,[x,.51,z],[width,.86,.24])
    block.physics.material='wood'
    level.objects.push(block)
    const box=(at,size,color,radius=.02)=>scenery.push({shape:'box',at,size,color,radius})
    box([x,.52,z],[width,.72,.22],'#EEA82C',.05)
    box([x,.877,z],[width,.11,.24],'#FFDB65')
    const n=Math.max(1,Math.round(width/.5))
    for(let k=0;k<n;k++){
      const mid=x-width/2+width*(k+.5)/n
      box([mid,.933,z],[.22,.012,.236],'#374851',.005)
      for(const side of [-1,1])scenery.push({shape:'box',at:[mid,.545,z+side*.111],size:[.22,.61,.012],color:'#374851',rotation:[0,0,-18]})
    }
    for(const side of [-1,1])box([x+side*(width/2-.1),.19,z],[.2,.23,.24],'#485060')
  }
}
function flies(level){
  level.scene.task='拍掉两只苍蝇，小心最后一只会加速！'
  for(const [i,o] of level.objects.entries()){
    const flight=o.behaviors.find(b=>b.type==='wander')
    Object.assign(flight,{min:[i?-1.35:-3.12,.55,-1.9],max:[i?3.12:1.35,1.08,1.9],speed:i?4.1:3.35,lastSpeed:5.1})
  }
}
const edits={L01:desk,L02:railway,L03:flies}
export function candidate(id,shunting=false){
  const edit=shunting&&id==='L02'?yard:edits[id]
  assert(Object.hasOwn(edits,id))
  const read=file=>JSON.parse(readFileSync('../production/levels/'+id+'/4/'+file+'.json','utf8'))
  const level=read('level'),art=read('art')
  // Navigation is part of art.json. A different destination requires a
  // different revision even when the physics of a neighbouring level is unchanged.
  level.revision=shunting?6:5
  for(const link of art.navigation)link.revision=level.revision
  edit(level,art)
  art.task=level.scene.task
  validate('Level',level)
  validateArt(art,level)
  return {level,art}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)for(const id of Object.keys(edits)){
  assert(process.argv.slice(2).every(a=>a==='--yard'),'expected only optional --yard')
  const shunting=process.argv.includes('--yard')
  const {level,art}=candidate(id,shunting)
  const dir=(shunting?'.cache/m1-yard':'.cache/m1-review')+'/levels/'+id+'/'+level.revision+'/'
  mkdirSync(dir,{recursive:true})
  for(const [key,value] of Object.entries({level,art}))writeFileSync(dir+key+'.json',JSON.stringify(value,null,2)+'\n')
  console.log(id,'@'+level.revision+' draft validated')
}
