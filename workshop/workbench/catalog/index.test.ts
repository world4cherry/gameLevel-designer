import {afterEach,beforeEach,expect,it} from 'vitest'
import {cpSync,mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createCatalog} from './index'
import {fullCount} from './audit'
import {manifest,sha} from './manifest'
import suites from '../../tools/suites.json'

let tmp:ReturnType<typeof mkdtempDisposableSync>
let archiveDir:string,playerDir:string,observeDir:string
// These integration tests each read, hash and archive the full catalog twice.
// File scans can exceed Vitest's 5s default on a shared Windows test host.
const archiveIO={timeout:60_000}
const load=(args:{qa?:string[],levels?:string,drafts?:string[]}={})=>
  createCatalog({archiveDir,playerDir,observeDir,runs:[],qa:[],...args})

beforeEach(()=>{
  mkdirSync('.cache',{recursive:true})
  tmp=mkdtempDisposableSync(resolve('.cache','catalog-'))
  archiveDir=resolve(tmp.path,'archive')
  playerDir=resolve(tmp.path,'dist')
  observeDir=resolve(tmp.path,'dist-test')
  mkdirSync(resolve(playerDir,'assets'),{recursive:true})
  mkdirSync(observeDir)
  writeFileSync(resolve(playerDir,'index.html'),
    '<script src="/assets/index-a.js"></script><a href="?id=unknown&v=1">unknown</a>')
  writeFileSync(resolve(playerDir,'assets/index-a.js'),"const ready=canvas.dataset.ready; fetch('/level.json')")
  writeFileSync(resolve(observeDir,'index.html'),'observe')
})
afterEach(()=>tmp.remove())

it('does not publish previews or test files and preserves original player bytes',archiveIO,async()=>{
  const c=await load()
  expect(c.entries.filter(e=>e.group==='current').map(e=>e.key)).toEqual(suites.current)
  expect(c.entries.filter(e=>e.group==='history').map(e=>e.key)).toEqual(suites.history)
  const count=(group:string)=>c.entries.filter(e=>e.group===group).map(e=>fullCount(e,'../production/levels'))
  expect(count('current')).toEqual([13,15,13])
  for(const [group,total] of [['history',104],['lab',18],['gallery',24]] as const)
    expect(count(group).reduce((a,b)=>a+b,0)).toBe(total)
  expect(c.entries.flatMap(e=>e.errors)).toEqual([])
  const entry=c.entries[0]
  expect(sha(c.cover(entry.key)!)).toBe(entry.coverHash)
  expect(c.cover('L01@5')).toBeUndefined()
  expect([...c.files.keys()].join(' ')).not.toMatch(/solution|acceptance|preview|layout|resources|observe/)
  const published=readFileSync(resolve(c.siteRoot,'index.html'),'utf8')
  expect(published).toBe(readFileSync(resolve(playerDir,'index.html'),'utf8'))
  expect(new Set([entry.contentHash,entry.playerHash,entry.observeHash,c.siteHash]).size).toBe(4)
  expect(entry.playerHash).toBe(sha(readFileSync(resolve(c.siteRoot,'..','player.tsv'))))
  expect(entry.playerHash).toBe(sha(readFileSync(resolve(c.siteRoot,'..','player-original.tsv'))))
  expect(c.diff('L01@4','L01@6').some(row=>row.kind==='修改'&&row.path.includes('导航'))).toBe(true)
  expect(()=>c.diff('L01@3','L02@4')).toThrow('同关')
  await c.verify(entry.key,true)
  writeFileSync(resolve(c.siteRoot,'outside.json'),'{}')
  await expect(c.verify(entry.key)).rejects.toThrow('未登记')
  await expect(load()).rejects.toThrow('未登记')
})

it('ignores legacy yard arguments without reading cached files or changing the official site',archiveIO,async()=>{
  const clean=await load()
  const yard=resolve(tmp.path,'m1-yard/levels')
  mkdirSync(resolve(yard,'L01/6'),{recursive:true})
  writeFileSync(resolve(yard,'L01/6/level.json'),'invalid stale draft')
  const c=await load({drafts:[yard,yard]})
  expect(c.siteHash).toBe(clean.siteHash)
  expect(c.draftFiles.size).toBe(0)
  expect(c.entries.filter(e=>e.group==='current').map(e=>e.key)).toEqual(['L01@6','L02@6','L03@6'])
  expect(c.entries.filter(e=>e.revision===4&&e.group==='history')).toHaveLength(3)
  expect(c.entries.filter(e=>e.group==='current').map(e=>e.summary).join(' ')).toMatch(/对齐.*调车.*提速/)
  expect(c.entries.flatMap(e=>e.errors)).toEqual([])
})

it('keeps one bad candidate visible while the others remain playable and rejects same-revision substitution',async()=>{
  cpSync('../production/models',resolve(tmp.path,'models'),{recursive:true})
  const levels=resolve(tmp.path,'levels')
  const folder=resolve(levels,'L01/6')
  cpSync('../production/levels/L01/6',folder,{recursive:true,filter:f=>!f.endsWith('preview.webp')})
  cpSync('../production/levels/L02/6',resolve(levels,'L02/6'),{recursive:true})
  const c=await load({levels})
  expect(c.entries[0].errors[0]).toContain('preview.webp')
  expect(c.cover('L01@6')).toBeUndefined()
  expect(c.entries[1].playable).toBe(true)
  writeFileSync(resolve(archiveDir,'identities','L02@6.tsv'),'changed')
  const conflict=await load({levels})
  expect(conflict.entries[1].playable).toBe(false)
  expect(conflict.entries[1].errors[0]).toContain('冲突')
})

it('blocks navigation from a candidate to a registered historical version',async()=>{
  cpSync('../production/models',resolve(tmp.path,'models'),{recursive:true})
  const levels=resolve(tmp.path,'levels')
  const folder=resolve(levels,'L01/6')
  cpSync('../production/levels/L01/6',folder,{recursive:true})
  cpSync('../production/levels/L02/4',resolve(levels,'L02/4'),{recursive:true})
  const resources=resolve(folder,'resources.json')
  const doc=JSON.parse(readFileSync(resources,'utf8'))
  for(const name of ['art.json','layout.json']){
    const path=resolve(folder,name)
    const data=JSON.parse(readFileSync(path,'utf8'))
    data.navigation.find((link:{id:string})=>link.id==='L02').revision=4
    const bytes=Buffer.from(JSON.stringify(data))
    writeFileSync(path,bytes)
    Object.assign(doc.files.find((f:{name:string})=>f.name===name),{bytes:bytes.length,sha256:sha(bytes)})
  }
  writeFileSync(resources,JSON.stringify(doc))
  const c=await load({levels})
  expect(c.entries.find(e=>e.key==='L02@4')?.playable).toBe(true)
  expect(c.entries[0].playable).toBe(false)
  expect(c.entries[0].errors).toContain('导航目标未在本组登记 L02@4')
})

it('ties public QA results to all three digests, removes private data and rechecks on save',archiveIO,async()=>{
  const {key,contentHash,playerHash,observeHash}= (await load()).entries[0]
  const info={key,contentHash,playerHash,observeHash,run:'qa-test',result:'通过',summary:'演练',expected:13,actual:13}
  const path=resolve(tmp.path,'qa.json')
  writeFileSync(path,JSON.stringify([{...info,expected:1,actual:1},{...info,playerHash:observeHash},
    {...info,contentHash:playerHash},{...info,private:'redacted'}]))
  const c=await load({qa:[path]})
  const qa=c.entries[0].independent
  expect(qa.map(q=>q.result)).toEqual(['阻塞','阻塞','阻塞','通过'])
  expect(qa[0].expected).toBe(13)
  expect(JSON.stringify(qa)).not.toContain('redacted')
  expect(c.entries[1].independent).toEqual([])
  writeFileSync(path,'[]')
  await expect(c.verify(key,true)).rejects.toThrow('独立摘要变动')
})

it('rejects unreferenced player files before packaging',async()=>{
  writeFileSync(resolve(playerDir,'assets/other.js'),'unreferenced')
  await expect(load()).rejects.toThrow('E_ASSET')
})

it('uses UTF-8 ordering, preserves exact bytes, and rejects invalid paths',()=>{
  const a=Buffer.from('one\r\n'),b=Buffer.from('ok')
  const lines=sha(b)+'\t2\ta\n'+sha(a)+'\t5\t测\n'
  expect(manifest(new Map([['测',a],['a',b]]))).toEqual({tsv:lines,hash:sha(lines)})
  expect(()=>manifest(new Map([['../escape',a]]))).toThrow('E_PATH')
})
