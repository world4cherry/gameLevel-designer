import {copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,readdirSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {parseArgs} from 'node:util'
import type {Server} from 'node:http'
import {options} from './replay-core'
import {targets,evidenceRun} from './runs'
import suites from './suites.json'
import {production} from './production'

// Follow the current Vite entry and lazy chunk graph. Copying every .js from
// assets/ would silently distribute stale test files from an earlier build.
export function releaseFiles(root:string){
  const seen=new Set<string>()
  function inspect(name:string){
    if(seen.has(name))return
    if(name!=='index.html'&&!/^assets\/[\w-]+\.(js|css|wasm)$/.test(name))
      throw Error('E_ASSET /dist/'+name)
    const path=resolve(root,name)
    if(!existsSync(path))throw Error('E_MISSING /dist/'+name)
    if(!lstatSync(path).isFile()||realpathSync(path)!==path)throw Error('E_PATH /dist/'+name)
    const data=readFileSync(path)
    if(!data.length)throw Error('E_EMPTY /dist/'+name)
    seen.add(name)
    if(name.endsWith('.wasm'))return
    const source=data.toString('utf8')
    const marker=source.match(/physics-overlay|stepsPerFrame|p95Ms|observe:|window\.observe|单步|(?:solution|acceptance)\.json|replay-browser|case-\d+\.frames|playwright/i)
    if(marker)throw Error('E_RELEASE /dist/'+name+' contains '+marker[0])
    if(name==='index.html'){
      const scripts=source.match(/<script\b[^>]*>/gi)??[]
      const entry=scripts[0]?.match(/\bsrc=["']\/(assets\/index-[\w-]+\.js)["']/)?.[1]
      if(scripts.length!==1||!entry)throw Error('E_RELEASE /dist/index.html expected one Vite entry')
      inspect(entry)
      for(const link of source.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["']/gi)){
        if(link[1]!=='data:,')inspect(link[1].replace(/^\//,''))
      }
    }else if(name.endsWith('.js')){
      if(name.startsWith('assets/index-')&&(!source.includes('dataset.ready')||!source.includes('/level.json')))
        throw Error('E_RELEASE /dist/'+name+' missing player entry')
      // Vite uses root-relative preload assets (including CSS) in addition
      // to the static and dynamic imports relative to the current JS file.
      for(const dep of source.matchAll(/["'](assets\/[\w.-]+)["']/g))inspect(dep[1])
      for(const dep of source.matchAll(/\b(?:from\s*|import\s*\(?\s*)["'](\.\/|\/assets\/)([\w.-]+)["']/g))
        inspect('assets/'+dep[2])
    }
  }
  inspect('index.html')
  for(const name of readdirSync(root)){
    if(name!=='index.html'&&name!=='assets')throw Error('E_ASSET /dist/'+name+' unreferenced')
  }
  for(const name of readdirSync(resolve(root,'assets'))){
    if(!seen.has('assets/'+name))throw Error('E_ASSET /dist/assets/'+name+' unreferenced')
  }
  return [...seen]
}

export function navigation(entries:{id:string,revision:number}[],levels:string,defaultKey?:string){
  if(!entries.length)throw Error('E_SCOPE empty navigation')
  const keys=new Set(entries.map(e=>e.id+'@'+e.revision))
  if(keys.size!==entries.length||defaultKey&&!keys.has(defaultKey))throw Error('E_REF /navigation')
  return {schemaVersion:1,defaultKey:defaultKey??[...keys][0],entries:entries.map(({id,revision})=>{
    const level=JSON.parse(readFileSync(resolve(levels,id,String(revision),'level.json'),'utf8').replace(/^\uFEFF/,''))
    return {id,revision,label:level.scene.title||id+' · '+revision}
  })}
}

// Legacy callers may still pass an entry list. The original HTML must be kept.
export function siteIndex(html:string,_entries:{id:string,revision:number}[]){return html}

export function selection(command:string,args:string[],root:string){
  const str={type:'string'} as const
  const {values}=parseArgs({args,options:{id:str,revision:str,levels:str,
    ...(command==='build'?{scope:str}:{}),
    ...(command==='screenshot'?{width:str,height:str}:{})}})
  const v=values as Record<string,string|undefined>
  if(v.scope!==undefined&&(v.id!==undefined||v.revision!==undefined))throw Error('E_CONFLICT /scope /id')
  const levels=resolve(v.levels??root)
  const entries=v.scope===undefined?[options(['--id',v.id??'','--revision',v.revision??'']).selections[0]]:
    targets(v.scope).map(key=>{const [id,r]=key.split('@');return {id,revision:Number(r)}})
  function size(field:string,value:string|undefined,d:number){
    if(value===undefined)return d
    if(!/^[1-9]\d{2,3}$/.test(value)||Number(value)>4096)throw Error('E_RANGE /'+field)
    return Number(value)
  }
  return {levels,entries,width:size('width',v.width,1280),height:size('height',v.height,720)}
}

export async function publish(command:string,args:string[],root:string){
  const {levels,entries,width,height}=selection(command,args,root)
  const {id,revision}=entries[0]
  const query='?id='+id+'&v='+revision
  const path=(id:string,rev:number)=>resolve(levels,id,String(rev))
  const validated=await Promise.all(entries.map(async e=>{
    const dir=path(e.id,e.revision)
    const v=await production('validate',['--dir',dir])
    if(!('id' in v)||v.id!==e.id)throw Error('E_REF /level.json/id '+dir+' expected '+e.id)
    if(v.revision!==e.revision)throw Error('E_REF /level.json/revision '+dir+' expected '+e.revision)
    return v
  }))
  const nav=navigation(entries,levels)
  if(command==='build'){
    const legacy=new Set(Object.values(suites).flat())
    if(entries.some(e=>!legacy.has(e.id+'@'+e.revision)))throw Error('E_SCOPE 未登记修订须先经集成批准')
    // Project the selected scope into external navigation. Data and
    // runtime are separate, so solution/acceptance never enter the release.
    const assets=new Map<string,string>()
    function add(src:string,dest:string){
      const absolute=resolve(src)
      if(realpathSync(absolute)!==absolute)throw Error('E_PATH '+src)
      assets.set(dest,absolute)
    }
    for(const name of releaseFiles('dist'))add('dist/'+name,name)
    for(const {id,revision} of entries){
      const dir=path(id,revision),prefix='levels/'+id+'/'+revision+'/'
      add(dir+'/level.json',prefix+'level.json')
      if(!existsSync(dir+'/art.json'))continue
      add(dir+'/art.json',prefix+'art.json')
      const art=JSON.parse(readFileSync(dir+'/art.json','utf8').replace(/^\uFEFF/,''))
      for(const item of art.assets){
        const name='models/'+item.sha256+'.glb'
        add(resolve(levels,'..',name),name)
      }
    }
    const run=evidenceRun(),out=run+'/site'
    for(const [name,src] of assets){
      mkdirSync(dirname(out+'/'+name),{recursive:true})
      copyFileSync(src,out+'/'+name)
    }
    writeFileSync(out+'/navigation.json',JSON.stringify(nav),{flag:'wx'})
    const hash=execFileSync(process.execPath,['tools/hash.mjs',out,run+'/site.tsv'],{
      encoding:'utf8',env:{...process.env,CHECK:'0'}}).split(' ')[0]
    return {scope:'开发预览，正式交付须使用 release publish',out,entry:'/'+query,hash,manifest:run+'/site.tsv',contents:validated.map(v=>v.hash)}
  }
  process.env.SHOWCASE='0'
  const serverPath='./serve.mjs'
  const {preview,browserReady}=await import(serverPath)
  const server:Server=preview('dist',0,[id,String(revision)],undefined,nav,levels)
  try{
    await browserReady(server)
    const address=server.address()
    if(!address||typeof address==='string')throw Error('E_SERVER /port')
    const url='http://127.0.0.1:'+address.port+'/'+query
    if(command==='preview'){
      console.log(url)
      await once(server,'close')
      return
    }
    const {chromium}=await import('playwright')
    const b=await chromium.launch({channel:'msedge'})
    try{
      const p=await b.newPage({viewport:{width,height},serviceWorkers:'block'})
      const errors:string[]=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.on('response',r=>{if(!r.ok()||/solution|acceptance|evidence/.test(r.url()))errors.push(r.url())})
      await p.goto(url)
      await p.waitForSelector('canvas[data-ready],dialog[open]',{timeout:12000})
      if(await p.locator('dialog[open]').count()||await p.evaluate(()=>typeof (window as any).observe!=='undefined'))
        throw Error('E_PREVIEW /canvas '+await p.innerText('body'))
      const file=evidenceRun()+'/'+id+'-'+revision+'-'+width+'x'+height+'.png'
      await p.screenshot({path:file})
      if(errors.length)throw Error('E_PREVIEW '+errors.join(', '))
      return {id,revision,width,height,file}
    }finally{await b.close()}
  }finally{server.close()}
}
