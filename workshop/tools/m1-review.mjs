// Local experience candidates. Only public level and art data are copied.
// Run with node --import tsx tools/m1-review.mjs from workshop/.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {validate} from '../contracts/validate.ts'
import {validateArt} from '../contracts/art.ts'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {yard} from './rail-yard.mjs'

const fixed=(id,position,size)=>({id,position,size,prefab:'box@1',physics:{type:'fixed'}})
const reference=id=>JSON.parse(readFileSync('../production/levels/'+id+'/6/level.json'))

function desk(level,art){
  level.scene.task=art.task
  const books=level.objects.filter(o=>o.tags.includes('book'))
  const ids=new Set(books.map(o=>o.id))
  for(const o of books)o.behaviors=o.behaviors.filter(b=>b.type!=='snap')
  const all=level.winCondition.child
  all.children=all.children.filter(c=>!ids.has(c.target)&&!(c.target==='mug'&&c.type==='angle'))
  all.children.push({type:'angle',target:'mug',axis:'up',value:0,tolerance:10})
  all.children.find(c=>c.target==='mug'&&c.type==='at').tolerance=.22
  all.children.push({type:'row',tag:'book',centerY:.11,tolerance:.22,angle:10,maxGap:.76,assist:.48})
  const current=reference('L01')
  for(const o of level.objects.filter(o=>o.tags.includes('pen'))){
    const actions=current.objects.find(p=>p.id===o.id).behaviors
    o.behaviors.find(b=>b.type==='drag').carryHeight=actions.find(b=>b.type==='drag').carryHeight
    const snap=actions.find(b=>b.type==='snap')
    Object.assign(o.behaviors.find(b=>b.type==='snap'),snap)
    all.children.find(c=>c.type==='at'&&c.target===o.id).position=[...snap.position]
  }
  // Use the actual Cozy tray, two open channels and cactus proxies for both drafts.
  level.objects.push(...current.objects.filter(o=>o.physics.type==='fixed'))
}
function railway(level,art){
  level.scene.task='从缺口移出三件障碍。长按拿起，滚轮或第二指调高可越过挡栏。'
  const plank=JSON.parse(readFileSync('../production/levels/L02/6/art.json')).assets.find(a=>a.id==='cozy-parts/plank-gold@1')
  art.assets.push(plank)
  // Opposite openings. Neither the train nor the sensor is obstructed.
  for(const [index,x,z,width] of [[1,-2.08,-1.42,3.32],[2,1.82,1.42,3.76],[3,-2.7,1.42,2.08],[4,2.625,-1.42,1.45]]){
    const block=fixed('barrier-'+index,[x,.51,z],[width,.86,.24])
    block.physics.material='wood'
    level.objects.push(block)
    const asset=JSON.parse(readFileSync('../art-review/catalog/assets.json')).assets.find(a=>a.id===plank.id)
    art.placements.push({bind:block.id,asset:asset.id,position:[0,0,0],pivot:'center',extent:width,yaw:90,
      stretch:[.24,.86,width].map((v,i)=>v* Math.max(...asset.size)/(width*asset.size[i]))})
  }
}
function bees(level,art){
  level.scene.task=art.task
  level.objects=reference('L03').objects
}
const edits={L01:desk,L02:railway,L03:bees}
export function candidate(id,shunting=false){
  const edit=shunting&&id==='L02'?yard:edits[id]
  assert(Object.hasOwn(edits,id))
  const read=file=>JSON.parse(readFileSync('../production/levels/'+id+'/4/'+file+'.json','utf8'))
  const level=read('level'),art=id==='L02'&&!shunting?read('art'):
    JSON.parse(readFileSync('../production/levels/'+id+'/6/art.json'))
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
  const {assets,...layout}=art
  writeFileSync(dir+'layout.json',JSON.stringify(layout,null,2)+'\n')
  const models=dir+'../../../models/'
  mkdirSync(models,{recursive:true})
  for(const {sha256} of assets){
    const name=sha256+'.glb'
    writeFileSync(models+name,readFileSync('../production/models/'+name))
  }
  console.log(id,'@'+level.revision+' draft validated')
}
