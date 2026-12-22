import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {execFileSync} from 'node:child_process'
import {cpSync,existsSync,mkdirSync,mkdtempDisposableSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {deliveryUsage,guardOutput,production,verifyDelivery} from './production'
import {auditCatalog,checkGlb,checkOrigins} from './intake-assets'

vi.mock('node:fs',async importOriginal=>{
  const fs=await importOriginal<typeof import('node:fs')>()
  return {...fs,realpathSync:vi.fn(fs.realpathSync)}
})
const lab='../production/levels/lab/1',desk='../production/levels/L01/4'
const run=(command:string,...args:string[])=>production(command,args)
const read=(file:string)=>JSON.parse(readFileSync(file,'utf8'))
const validate=(dir:string)=>run('validate','--dir',dir)
let tmp:ReturnType<typeof mkdtempDisposableSync>,out:string
beforeEach(()=>{
  mkdirSync('.cache',{recursive:true})
  tmp=mkdtempDisposableSync(resolve('.cache','r07-'))
  out=join(tmp.path,'copy')
})
afterEach(()=>{vi.resetAllMocks();tmp.remove()})

it('rejects malformed budget before creating a public kit directory',()=>{
  const file=join(tmp.path,'budget.json')
  writeFileSync(file,JSON.stringify({level:-1}))
  expect(()=>execFileSync(process.execPath,['tools/operator-kit.mjs',out,file],{stdio:'pipe'}))
    .toThrow('E_BUDGET')
  expect(existsSync(out)).toBe(false)
})

it('A07.2 protects original data, author kit, player and tool directories',()=>{
  for(const dir of ['../production','public','dist','dist-test','tools','player','engine','contracts']){
    expect(()=>guardOutput(join(dir,'new.json'))).toThrow('E_PATH')
  }
  for(const dir of ['data','selfcheck'])expect(()=>guardOutput(join(dir,'new.json'))).not.toThrow()
})
it('A07.1 initializes and restores immutable source bytes with hash.mjs digests',async()=>{
  const expected=execFileSync(process.execPath,['tools/hash.mjs',lab,join(tmp.path,'src.tsv')],{encoding:'utf8'}).split(' ')[0]
  expect(await run('init','--from',lab,'--out',out)).toMatchObject({id:'lab',revision:1,seed:42,hash:expected})
  const restored=join(tmp.path,'archive','levels','lab','1')
  expect(await run('restore','--from',out,'--out',restored)).toMatchObject({hash:expected})
  expect(await run('diff','--from',lab,'--to',restored)).toMatchObject({equal:true,changes:[]})
  expect(await run('diff','--from',out,'--to','../production/levels/lab/2')).toMatchObject({
    equal:false,changes:expect.arrayContaining([expect.objectContaining({name:'level.json'})])
  })
  for(const file of readdirSync(restored))
    expect(readFileSync(join(lab,file)).equals(readFileSync(join(restored,file)))).toBe(true)
})
it('A07.2 refuses overwrites, protected destinations and mismatched URL paths',async()=>{
  await run('init','--from',lab,'--out',out)
  for(const command of ['init','restore']){
    await expect(run(command,'--from',lab,'--out',out)).rejects.toThrow('E_EXISTS')
    for(const target of ['../production',join(out,'nested'),join(tmp.path,'levels/lab/2'),join(tmp.path,'levels/other/1')])
      await expect(run(command,'--from',out,'--out',target)).rejects.toThrow('E_PATH')
  }
  expect(existsSync(join(tmp.path,'levels'))).toBe(false)
})
it('A07.2 rejects redirected sources and ancestors before creating any output',async()=>{
  await run('init','--from',lab,'--out',out)
  // Simulate the canonical-path difference without requiring symlink creation privileges.
  const fs=await vi.importActual<typeof import('node:fs')>('node:fs')
  vi.mocked(realpathSync).mockImplementation(path=>path===out?join(tmp.path,'elsewhere'):fs.realpathSync(path))
  await expect(validate(out)).rejects.toThrow('E_PATH')
  await expect(run('restore','--from',lab,'--out',join(out,'nested','copy'))).rejects.toThrow('E_PATH')
  expect(existsSync(join(out,'nested'))).toBe(false)
})
it.each([
  ['other'],['init','--from',lab],['validate','--dir',lab,'--dir',lab],
  ['restore','--from',lab,'--to','out'],['diff','--from',lab,'--to','']
])('A07.2 rejects invalid options: %s',async(command,...args)=>{
  await expect(run(command,...args)).rejects.toThrow('E_ARGS')
})
it('A07.2 a missing solution fails even if a level and screenshot exist',async()=>{
  await expect(validate('../production/levels/interaction/3')).rejects.toThrow('E_MISSING /solution.json')
})
it.each([
  [lab,'preview.webp'],['../production/levels/gallery/1','preview.webp'],[desk,'preview.webp'],
  [desk,'resources.json'],['../production/levels/L02/1','resources.json']
])('A07.2 rejects %s snapshots missing %s even in a different folder',async(dir,file)=>{
  cpSync(dir,out,{recursive:true,filter:p=>!p.endsWith(file)})
  await expect(validate(out)).rejects.toThrow('E_MISSING /'+file)
})
it('A07.2 rejects malformed documents and unexpected content without copying',async()=>{
  await run('init','--from',lab,'--out',out)
  writeFileSync(join(out,'solution.json'),'{')
  await expect(validate(out)).rejects.toThrow('E_JSON /solution.json')
  writeFileSync(join(out,'notes.txt'),'unexpected')
  const target=join(tmp.path,'restored')
  await expect(run('restore','--from',out,'--out',target)).rejects.toThrow('E_PATH /notes.txt')
  expect(existsSync(target)).toBe(false)
})
const faults:[string,(data:any)=>void,string][]=[
  ['level',d=>d.objects[0].physics.mass=-1,'/objects/0/physics/mass'],
  ['solution',d=>d.levelId='other','/levelId'],
  ['solution',d=>d.revision++,'/revision'],
  ['solution',d=>d.seed++,'/seed'],
  ['solution',d=>d.steps.find((s:any)=>s.target).target='gone','/target'],
  ['acceptance',d=>d.seed++,'/seed'],
  ['acceptance',d=>d.cases.forEach((c:any)=>c.source='independent'),'/cases/0/source'],
  ['acceptance',d=>d.cases[0].expected.raw['objects/gone/locked']=false,'/expected/raw'],
  ['art',d=>d.models[0].bind='gone','/models/0/bind'],
  ['layout',d=>d.title='mismatch','differs from art.json'],
  ['resources',d=>d.files[0].bytes++,'/files/0/bytes'],
  ['resources',d=>d.files[0].sha256='0'.repeat(64),'/files/0/sha256'],
  ['resources',d=>d.files[0].runtime=!d.files[0].runtime,'/files/0/runtime'],
  ['resources',d=>d.files[0].name='../level.json','/files/0/name'],
  ['resources',d=>d.files.pop(),'/files'],
  ['resources',d=>d.license='unknown','/license'],
  ['resources',d=>d.externalAssets[0].inputHash='0'.repeat(64),'/externalAssets'],
  ['resources',d=>d.source='unknown','/source'],
]
it.each(faults)('A07.2 reports %s file and path for rejected input (#%#)',async(name,change,at)=>{
  out=join(tmp.path,'levels/L01/4')
  await run('init','--from',desk,'--out',out)
  const file=join(out,name+'.json'),data=read(file)
  change(data)
  writeFileSync(file,JSON.stringify(data))
  await expect(validate(out)).rejects.toThrow(name+'.json')
  await expect(validate(out)).rejects.toThrow(at)
})
it('A07.2 copies only the referenced GLBs and rejects a mismatched model',async()=>{
  const target=join(tmp.path,'levels/gallery/1')
  await run('init','--from','../production/levels/gallery/1','--out',target)
  const refs=read(join(target,'art.json')).assets.map((a:{sha256:string})=>a.sha256+'.glb')
  expect(readdirSync(join(tmp.path,'models')).sort()).toEqual(refs.sort())
  writeFileSync(join(tmp.path,'models',refs[0]),'modified')
  await expect(validate(target)).rejects.toThrow('E_HASH /models/')
})

const gallery='../production/levels/gallery/1',catalog='../art-review/catalog'
const save=(name:string,value:unknown)=>writeFileSync(name,JSON.stringify(value))
it('E03 audits the approved offline GLBs, conversion records and licences',()=>{
  expect(auditCatalog(catalog)).toEqual({assets:499,models:499,bytes:347574788})
})
it('E03 detects inconsistent sources even if a new release updates all file digests',()=>{
  const {assets}=read(join(catalog,'assets.json')),proof=read(join(catalog,'grab3d.json')),log=read(join(catalog,'approved.json'))
  expect(proof.records).toHaveLength(481)
  expect(new Set(proof.records.map((r:{kit:string})=>r.kit)).size).toBe(17)
  expect(log.approved.filter((r:{part?:unknown})=>r.part)).toHaveLength(19)
  const testProof=()=>checkOrigins(assets,proof,log)
  expect(testProof).not.toThrow()
  proof.records.push(proof.records[0])
  expect(testProof).toThrow('E_PROOF')
  proof.records.pop()
  assets.at(-1).inputHash=log.approved.at(-1).inputHash=assets[0].inputHash
  expect(testProof).toThrow('E_PROOF')
})
it('E03 rejects extra object files before verifying the individual GLBs',()=>{
  const alt=join(tmp.path,'catalog')
  mkdirSync(join(alt,'objects'),{recursive:true})
  for(const name of ['assets.json','approved.json','grab3d.json'])cpSync(join(catalog,name),join(alt,name))
  for(const row of read(join(alt,'assets.json')).assets)writeFileSync(join(alt,'objects',row.sha256+'.glb'),'')
  writeFileSync(join(alt,'objects','extra.glb'),'')
  expect(()=>auditCatalog(alt)).toThrow('E_CATALOG /objects')
})
it('E03 validates all existing revisions without regenerating their manifests',()=>{
  for(const id of ['L01','L02','L03'])for(const revision of [1,2,3,4,6])
    expect(verifyDelivery('../production/levels/'+id+'/'+revision).info).toMatchObject({id,revision})
})
it('E03 draft is explicit and requires valid data even outside the current group',()=>{
  cpSync(lab,out,{recursive:true,filter:p=>!p.endsWith('preview.webp')})
  expect(verifyDelivery(out,{draft:true}).level.id).toBe('lab')
  expect(()=>verifyDelivery(out)).toThrow('E_MISSING /preview.webp')
  writeFileSync(join(out,'preview.webp'),'not an image')
  expect(()=>verifyDelivery(out)).toThrow('E_COVER')
  cpSync(join(lab,'preview.webp'),join(out,'preview.webp'))
  expect(()=>verifyDelivery(out)).toThrow('E_MISSING /resources.json')
  const resources=verifyDelivery(out,{draft:true}).resources
  expect(resources.source).toContain('Grab3D Cozy')
  expect(resources.license).toBe('CC0-1.0')
  expect(resources.externalAssets).toEqual([])
  save(join(out,'resources.json'),resources)
  expect(verifyDelivery(out).resources.files).toHaveLength(4)
  cpSync(join(gallery,'preview.webp'),join(out,'preview.webp'))
  expect(()=>verifyDelivery(out)).toThrow('E_HASH')
})
it('E03 unregistered existing interaction fixture still requires a formal screenshot',()=>{
  cpSync('../production/levels/interaction/3',out,{recursive:true,filter:p=>!p.endsWith('preview.webp')})
  expect(()=>verifyDelivery(out)).toThrow('E_MISSING /preview.webp')
})
it('E03 reports a missing or altered proof, altered catalogue and missing delivery GLB',()=>{
  const alt=join(tmp.path,'catalog')
  mkdirSync(alt)
  cpSync(join(catalog,'assets.json'),join(alt,'assets.json'))
  const draft={catalog:alt,draft:true}
  expect(()=>verifyDelivery(gallery,draft)).toThrow(/E_PROOF.*grab3d.json/)
  writeFileSync(join(alt,'grab3d.json'),'CC0')
  expect(()=>verifyDelivery(gallery,draft)).toThrow(/E_PROOF.*expected/)
  const altered=read(join(alt,'assets.json'))
  altered.assets[0].inputHash='0'.repeat(64)
  save(join(alt,'assets.json'),altered)
  expect(()=>verifyDelivery(gallery,draft)).toThrow('E_CATALOG')
  const dir=join(tmp.path,'levels/gallery/1')
  cpSync(gallery,dir,{recursive:true})
  expect(()=>verifyDelivery(dir,{draft:true})).toThrow(/E_MISSING.*\.glb/)
})
it('E03 accepts signed zero after JSON roundtrip but rejects a nonzero shift',async()=>{
  const dir=join(tmp.path,'levels/gallery/1')
  await run('init','--from',gallery,'--out',dir)
  const file=join(dir,'layout.json'),layout=read(file),art=read(join(dir,'art.json'))
  art.placements[0].position[1]=0
  save(join(dir,'art.json'),art)
  layout.placements[0].position[1]='signed-zero'
  const input=JSON.stringify(layout)
  writeFileSync(file,input.replace('"signed-zero"','-0.0'))
  expect(()=>verifyDelivery(dir,{draft:true})).not.toThrow()
  writeFileSync(file,input.replace('"signed-zero"','-1e-9'))
  expect(()=>verifyDelivery(dir,{draft:true})).toThrow('differs from art.json')
})

it('E03 rejects stale layouts, duplicate asset IDs and untrusted conversion metadata',async()=>{
  const dir=join(tmp.path,'levels/gallery/1')
  await run('init','--from',gallery,'--out',dir)
  const options={draft:true}
  const resources=verifyDelivery(dir,options).resources
  save(join(dir,'resources.json'),resources)
  expect(verifyDelivery(dir).models.size).toBe(7)
  resources.externalAssets[0].inputHash='0'.repeat(64)
  save(join(dir,'resources.json'),resources)
  expect(()=>verifyDelivery(dir)).toThrow('/resources.json/externalAssets')
  const path=join(dir,'layout.json'),layout=read(path)
  layout.placements[0].yaw+=1
  save(path,layout)
  expect(()=>verifyDelivery(dir,options)).toThrow('differs from art.json')
  const art=read(join(dir,'art.json'))
  art.assets.push(art.assets[0])
  save(join(dir,'art.json'),art)
  expect(()=>verifyDelivery(dir,options)).toThrow('E_DUPLICATE')
})
it('E03 cross-level shared model bytes count once, every declared limit is enforced',()=>{
  const docs=[gallery,'../production/levels/gallery/2'].map(path=>verifyDelivery(path,{draft:true}))
  expect(read(join(gallery,'art.json')).placements.length).toBeGreaterThan(docs[0].models.size)
  // The two scenes share the Cozy tabletop.
  const duplicates=[...docs[0].models].filter(([name])=>docs[1].models.has(name))
  const usage=deliveryUsage(docs,123)
  const shared=duplicates.reduce((n,[,model])=>n+model.length,0)
  expect(shared).toBeGreaterThan(0)
  expect(usage.collection).toBe(usage.levels[0].bytes+usage.levels[1].bytes-shared)
  const limits={level:Math.max(...usage.levels.map(l=>l.bytes)),installation:123,collection:usage.collection}
  expect(deliveryUsage(docs,123,limits).collection).toBe(usage.collection)
  for(const key of ['installation','level','collection'] as const)
    expect(()=>deliveryUsage(docs,123,{[key]:limits[key]-1})).toThrow('E_BUDGET /budget/'+key)
  expect(()=>verifyDelivery(gallery,{draft:true,budget:{installation:1}})).toThrow('installationBytes')
  expect(()=>verifyDelivery(gallery,{draft:true,budget:{level:-1}})).toThrow('E_BUDGET')
})
it.each(['level','collection','installation'])('E03 preflight validates %s even before a delivery exists',kind=>{
  expect(deliveryUsage([],0,{[kind]:0}).collection).toBe(0)
  for(const limit of [-1,0.5,Number.MAX_SAFE_INTEGER+1,'1',null])
    expect(()=>deliveryUsage([],0,{[kind]:limit})).toThrow('E_BUDGET /budget/'+kind)
})
it('E03 rejects a remote GLB image and a truncated BIN chunk independently of digest validation',()=>{
  const model=[...verifyDelivery(gallery,{draft:true}).models.values()][0]
  expect(()=>checkGlb(model.subarray(0,-1),'fixture')).toThrow('E_GLB')
  const n=model.readUInt32LE(12),doc=JSON.parse(model.toString('utf8',20,n+20))
  doc.images=[{uri:'https://invalid.example/texture.png'}]
  const json=Buffer.from(JSON.stringify(doc)),padding=Buffer.alloc((4-json.length%4)%4,32)
  const changed=Buffer.concat([model.subarray(0,20),json,padding,model.subarray(20+n)])
  changed.writeUInt32LE(changed.length,8)
  changed.writeUInt32LE(json.length+padding.length,12)
  expect(()=>checkGlb(changed,'fixture')).toThrow('fixture/uri')
})
