// Build source-identical and mutated simulation modules in separate in-memory bundles.
// No player, no browser, no production writes, no credit towards input coverage.
import {createRequire} from 'node:module'
import {gzipSync} from 'node:zlib'
import {dir,o,hash,assert,eq,root,save,json,data,sha,identity,fs} from './rt-base.mjs'
import {oracle} from './rt-oracle.mjs'
const build=createRequire(o.work+'/package.json')('esbuild').build
const seal=json(dir+'/seal.json')
eq(identity(o),seal.identities)
const out=fs.mkdtempSync(dir+'/fault-')
const source=data(o.work+'/capabilities/rules.ts')
const from='return compare(targets.filter(o => !o.alive).length, node)'
const to='return compare(2 * targets.filter(o => !o.alive).length, node)'
eq(source.split(from).length,2)
const results=[]
const faults=[
  {id:'L01',change:'hold child replaced by red book at [-2.85, .11, -2]'},
  {id:'L02',change:'track count == 0 becomes <= 1'},
  {id:'L03',change:{file:'capabilities/rules.ts',from,to}}
]
save(out+'/intent.json',{at:new Date().toISOString(),seal:hash(dir+'/seal.json'),script:hash(root+'/rt-fault.mjs'),faults})
async function load(id,stage){
  const mutate=stage==='fault'&&id==='L03'
  let touched=0
  const {outputFiles:[{contents}]}=await build({
    stdin:{contents:"export {simulate} from './engine/world'; export {default as R} from '@dimforge/rapier3d-compat'",resolveDir:o.work,loader:'ts'},
    bundle:true,platform:'browser',format:'esm',write:false,define:{'import.meta.env.MODE':'"observe"','import.meta.env.CT_INTERNAL':'false'},
    plugins:[{name:'in-memory-copy',setup(b){
      b.onLoad({filter:/capabilities[\\/]rules\.ts$/},args=>{
        eq(data(args.path),source)
        touched++
        return {contents:mutate?source.replace(from,to):source,loader:'ts'}
      })
    }}]
  })
  eq(touched,1)
  const {R,simulate}=await import('data:text/javascript;base64,'+Buffer.from(contents).toString('base64')+'#'+id+'-'+stage)
  await R.init()
  return {simulate,bundle:sha(contents)}
}
function test(id,stage,simulate,bundle,valid=false){
  const seed=json(o.src+'/production/levels/'+id+'/6/level.json')
  const level=structuredClone(seed)
  const cfg=level.winCondition
  if(id==='L01'){
    const end=[[-2.85,.11,-2],[-1.05,.11,-2],[.75,.11,-2],[2.5,1.15,-2],[3,1.15,-2],[2.7,.55,.35]]
    for(let i=0;i<(valid?6:1);i++)Object.assign(level.objects[i],{position:end[i],rotation:[0,0,0]})
    if(stage==='fault')cfg.child={type:'at',target:'book-red',position:end[0],tolerance:.06}
  }else if(id==='L02'){
    const end=[[3.28,valid?1.845:-.615],[.04,-1.845],[-1.04,-1.845],[1.66,-1.23],[1.12,1.23],[2.2,-2.46],[-1.04,2.46],[1.66,2.46]]
    end.forEach(([x,z],i)=>level.objects[i].position=[x,.285,z])
    if(stage==='fault')Object.assign(cfg.child.children[2],{op:'<=',value:1})
  }
  const sim=simulate(level)
  try{
    if(id==='L03'){assert(sim.click(sim.items[0]));sim.step();if(valid)assert(sim.click(sim.items[1]))}
    for(let i=0;i<90;i++)sim.step()
    const raw={frames:sim.frames}
    const bytes=gzipSync(JSON.stringify(raw)),file=id+'-'+(valid?'positive':stage)+'.json.gz'
    fs.writeFileSync(out+'/'+file,bytes,{flag:'wx'})
    let verdict
    if(stage==='fault'){
      assert.throws(()=>oracle(id+'@6',raw,0,{logic:true}),e=>{
        verdict=e.message
        return e.code==='ERR_ASSERTION'&&e.message.startsWith('T01 early settlement')
      })
    }else verdict=oracle(id+'@6',raw,+valid,{logic:true})
    results.push({id,stage,valid,bundle,seed:level.seed,config:cfg,file,hash:sha(bytes),verdict})
  }finally{sim.dispose()}
}
try{
  for(const {id} of faults){
    const clean=await load(id,'before')
    test(id,'before',clean.simulate,clean.bundle)
    const broken=await load(id,'fault')
    eq(clean.bundle!==broken.bundle,id==='L03')
    test(id,'fault',broken.simulate,broken.bundle)
    const restored=await load(id,'restored')
    eq(restored.bundle,clean.bundle)
    test(id,'restored',restored.simulate,restored.bundle)
    test(id,'restored',restored.simulate,restored.bundle,true)
  }
  eq(identity(o),seal.identities)
  save(out+'/pass.json',{at:new Date().toISOString(),results})
  console.log(out,results.map(row=>[row.id,row.valid,row.verdict]))
}catch(e){
  save(out+'/failure.json',{results,error:String(e.message),stack:String(e.stack).slice(-1500)})
  console.error(out,String(e.message),String(e.stack).slice(-600));process.exitCode=1
}
