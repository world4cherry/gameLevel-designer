import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {execFileSync} from 'node:child_process'
import {cpSync,existsSync,mkdirSync,mkdtempDisposableSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {guardOutput,production} from './production'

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
  ['resources',d=>d.files[0].runtime=false,'/files/0/runtime'],
  ['resources',d=>d.files[0].name='../level.json','/files/0/name'],
  ['resources',d=>d.files.pop(),'/files'],
]
it.each(faults)('A07.2 reports %s file and path for rejected input (#%#)',async(name,change,at)=>{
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
