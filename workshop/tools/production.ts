declare const __AUTHOR_KIT__:boolean
import {createHash} from 'node:crypto'
import {lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {ContractError,validate} from '../contracts/validate'
import {validateArt} from '../contracts/art'
import type {Level} from '../engine/types'
import suites from './suites.json'
import {approvedCatalog} from './intake-assets'

// Only the operator supports the legacy suite-specific defaults. In the
// author bundle every completed draft needs its own capture and manifest.
const formal=typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?null:new Set([...suites.current,...suites.history])
const withPreview=typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?null:new Set([...formal!,...suites.lab,...suites.gallery,...suites.sample])
const allowedFiles=new Set(['level.json','solution.json','acceptance.json','preview.webp',
  'layout.json','art.json','resources.json'])
const sha=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')
const stat=(path:string)=>lstatSync(path,{throwIfNoEntry:false})
function fail(code:string,path:string,detail:string):never{
  throw Error(code+' /'+path+' '+detail)
}
function bytes(path:string){
  const s=stat(path)
  if(!s)fail('E_MISSING',basename(path),path)
  if(!s.isFile()||realpathSync(path)!==path)fail('E_PATH',basename(path),path)
  return readFileSync(path)
}
function parse(data:Buffer,file:string){
  try{return JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''))}
  catch(e){fail('E_JSON',file,String(e))}
}
function check(file:string,run:()=>void){
  try{run()}catch(e){
    if(e instanceof ContractError)fail(e.code,file+e.path,e.message)
    const detail=String(e)
    fail(detail.match(/\bE_[A-Z_]+\b/)?.[0]??'E_SCHEMA',file,detail)
  }
}
function fileInfo(name:string,data:Buffer){
  return {name,bytes:data.length,sha256:sha(data)}
}
type Entry=ReturnType<typeof fileInfo>

function verifyResources(manifest:any,files:Entry[],level:Level,parts:number){
  const expect={schemaVersion:1,levelId:level.id,revision:level.revision,seed:level.seed,parts}
  for(const [key,value] of Object.entries(expect)){
    if(manifest?.[key]!==value)fail('E_REF','resources.json/'+key,'expected '+value)
  }
  const remaining=new Map(files.filter(f=>f.name!=='resources.json').map(f=>[f.name,f]))
  if(!Array.isArray(manifest.files))fail('E_SCHEMA','resources.json/files','expected array')
  for(const [index,row] of manifest.files.entries()){
    const path='resources.json/files/'+index,entry=remaining.get(row?.name)
    if(!entry)fail('E_REF',path+'/name','unexpected or duplicate '+row?.name)
    const runtime=entry.name==='level.json'||entry.name==='art.json'
    if(row.runtime!==runtime)fail('E_REF',path+'/runtime',entry.name)
    for(const key of ['bytes','sha256'] as const){
      if(entry[key]!==row[key])fail('E_HASH',path+'/'+key,entry.name)
    }
    remaining.delete(entry.name)
  }
  if(remaining.size)fail('E_MISSING','resources.json/files',[...remaining.keys()].join(', '))
}

// A flat backup directory is fine for self-contained samples. A playable
// directory in a levels tree must also match its URL and model storage.
function checkLocation(dir:string,level:Level,hasModels:boolean){
  const levels=resolve(dir,'../..')
  if(basename(levels).toLowerCase()==='levels'){
    if(basename(dirname(dir))!==level.id)fail('E_PATH','level.json/id',dir+' expected '+level.id)
    if(basename(dir)!==String(level.revision))fail('E_PATH','level.json/revision',dir+' expected '+level.revision)
  }else if(hasModels)fail('E_PATH','dir','external models require <base>/levels/<id>/<revision>')
}

export type DeliveryBudget=Partial<Record<'level'|'installation'|'collection',number>>
type Verification={catalog?:string,draft?:boolean,budget?:DeliveryBudget,installationBytes?:number}
function checkCover(b:Buffer){
  const invalid=()=>fail('E_COVER','preview.webp','expected WebP screenshot from release player')
  if(b.length<30||b.toString('latin1',0,4)!=='RIFF'||b.toString('latin1',8,12)!=='WEBP'||
     b.readUInt32LE(4)!==b.length-8)invalid()
  let image=false
  for(let pos=12;pos<b.length;){
    if(pos+8>b.length)invalid()
    const tag=b.toString('latin1',pos,pos+4),n=b.readUInt32LE(pos+4)
    pos+=8
    if(pos+n+(n%2)>b.length)invalid()
    if(tag==='VP8 '||tag==='VP8L'){
      if(image||n<10||(tag==='VP8 '?b.readUIntLE(pos+3,3)!==0x2a019d:b[pos]!==0x2f))invalid()
      image=true
    }else if(!['VP8X','ICCP','ALPH','EXIF','XMP '].includes(tag))invalid()
    pos+=n+(n%2)
  }
  if(!image)invalid()
}

// JSON.stringify serializes negative zero as zero. Keep the original bytes
// for hashing and compare only the decoded layout coordinates semantically.
function layoutValues(value:any):any{
  if(Object.is(value,-0))return 0
  if(Array.isArray(value))return value.map(layoutValues)
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,layoutValues(v)]))
  return value
}

function snapshot(dir:string,options?:Verification){
  const s=stat(dir)
  if(!s)fail('E_MISSING','dir',dir)
  if(!s.isDirectory()||realpathSync(dir)!==dir)fail('E_PATH','dir',dir)
  const data=new Map<string,Buffer>()
  for(const file of readdirSync(dir).sort()){
    if(!allowedFiles.has(file))fail('E_PATH',file,'unexpected revision file')
    data.set(file,bytes(join(dir,file)))
  }
  function json(file:string){
    const b=data.get(file)
    if(!b)fail('E_MISSING',file,dir)
    return parse(b,file)
  }
  const level:Level=json('level.json')
  check('level.json',()=>validate('Level',level))
  checkLocation(dir,level,false)
  const key=level.id+'@'+level.revision
  if(options?!options.draft:!withPreview||withPreview.has(key)){
    if(!data.get('preview.webp')?.length)fail('E_MISSING','preview.webp',dir+' capture release screenshot')
  }
  if(data.has('preview.webp'))checkCover(data.get('preview.webp')!)
  if((options?!options.draft:!formal||formal.has(key))&&!data.get('resources.json')?.length)
    fail('E_MISSING','resources.json',dir+' generate manifest after capture')
  const solution=json('solution.json'),acceptance=json('acceptance.json')
  check('solution.json',()=>validate('Solution',solution,level))
  check('acceptance.json',()=>validate('Acceptance',acceptance,level))
  if(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__){
    if(acceptance.cases.some((c:{source:string})=>c.source!=='author'))
      fail('E_SOURCE','acceptance.json/cases','author only')
    if(!acceptance.cases.some((c:{expected:{settlements:number}})=>c.expected.settlements===0))
      fail('E_NEGATIVE','acceptance.json/cases','at least one author case must expect zero settlements')
  }else if(acceptance.cases[0].source!=='author')fail('E_SOURCE','acceptance.json/cases/0/source','author only')
  const ids=new Set(level.objects.map(o=>o.id))
  for(const [i,c] of acceptance.cases.entries()){
    for(const key of Object.keys(c.expected.raw)){
      if(key.startsWith('objects/')&&!ids.has(key.split('/')[1]))
        fail('E_REF','acceptance.json/cases/'+i+'/expected/raw',key)
    }
  }
  const models=new Map<string,Buffer>()
  const externalAssets:ReturnType<ReturnType<typeof approvedCatalog>['verify']>[]=[]
  let parts=0
  if(level.scene.art){
    const art=json('art.json')
    check('art.json',()=>validateArt(art,level))
    const {assets,...layout}=art
    if(!isDeepStrictEqual(layoutValues(json('layout.json')),layoutValues(layout)))fail('E_REF','layout.json','differs from art.json')
    parts=art.models?.reduce((n:number,m:{parts:unknown[]})=>n+m.parts.length,0)??0
    if(assets.length){
      checkLocation(dir,level,true)
      const catalog=approvedCatalog(resolve(options?.catalog||process.env.CATALOG||(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'catalog':'../art-review/catalog')))
      for(const [i,asset] of assets.entries()){
        check('art.json/assets/'+i+' '+asset.id,()=>externalAssets.push(catalog.verify(asset)))
        const name=asset.sha256+'.glb',model=bytes(resolve(dir,'../../../models',name))
        if(model.length!==asset.bytes||sha(model)!==asset.sha256)fail('E_HASH','models/'+name,asset.id)
        models.set(name,model)
      }
    }
  }else if(data.has('art.json')||data.has('layout.json'))fail('E_REF','level.json/scene/art','missing art reference')
  const files=Array.from(data,([name,b])=>fileInfo(name,b))
  // view.ts embeds the Cozy meshes in the player. Gallery layouts instead
  // supply their own GLBs and/or procedural parts. Never charge an embedded
  // mesh as a per-level external model.
  const embedded=!level.scene.art&&level.objects.some(o=>o.physics.collider?.shape!=='cylinder'||o.prefab==='book@1')
  const resources={schemaVersion:1,levelId:level.id,revision:level.revision,seed:level.seed,
    source:externalAssets.length?'catalog/assets.json':embedded?'Grab3D Cozy · 播放器内置网格（catalog/assets.json）':'工坊原创程序化几何',
    license:externalAssets.length||embedded?'CC0-1.0':'LicenseRef-Workshop-Internal',externalAssets,
    unit:'m',axes:'XYZ, +Y up',origin:'world or bound body center',colliders:'level.json',parts,
    files:files.filter(f=>f.name!=='resources.json').map(f=>({...f,runtime:['level.json','art.json'].includes(f.name)}))}
  if(data.has('resources.json')){
    const manifest=json('resources.json')
    verifyResources(manifest,files,level,parts)
    // Only file order varies in v1. The operator commands (without options)
    // must check the same provenance and licence fields as author intake.
    const actual={...manifest,files:[...manifest.files].sort((a,b)=>a.name<b.name?-1:1)}
    for(const name of new Set([...Object.keys(resources),...Object.keys(actual)]))
      if(!isDeepStrictEqual(actual[name],resources[name as keyof typeof resources]))
        fail('E_REF','resources.json/'+name,'stale or unapproved field, regenerate manifest')
  }
  // Same sorted, relative, LF-terminated digest as tools/hash.mjs. External
  // GLBs are content-addressed in art.json and verified independently above.
  const hash=sha(files.map(f=>[f.sha256,f.bytes,f.name].join('\t')+'\n').join(''))
  const info={id:level.id,revision:level.revision,seed:level.seed,dir,hash,files,models:[...models.keys()]}
  return {info,data,models,level,resources}
}

export function verifyDelivery(dir:string,options:Verification={}){
  const doc=snapshot(resolve(dir),options)
  deliveryUsage([doc],options.installationBytes,options.budget)
  return doc
}

// Payload only. The installation includes tools and source material, the
// runtime includes level/art and referenced GLBs, counted once by digest.
export function deliveryUsage(docs:ReturnType<typeof snapshot>[],installationBytes?:number,budget:DeliveryBudget={}){
  const checked=(kind:keyof DeliveryBudget,actual:number,key='')=>{
    const limit=budget[kind]
    if(!Number.isSafeInteger(actual)||actual<0||limit!==undefined&&actual>limit)
      fail('E_BUDGET','budget/'+kind,key+' actual='+actual+' limit='+limit+' bytes')
    return actual
  }
  const kinds=['installation','collection','level'] as const
  if(!budget||typeof budget!=='object'||Array.isArray(budget)||
    Object.keys(budget).some(k=>!kinds.some(kind=>kind===k)))
    fail('E_BUDGET','budget','expected installation/collection/level byte limits')
  // Kit packing and preflight have no levels yet. Validate every configured cap now.
  for(const kind of kinds){
    const limit=budget[kind]
    if(limit!==undefined&&(!Number.isSafeInteger(limit)||limit<0))
      fail('E_BUDGET','budget/'+kind,'expected non-negative safe integer bytes')
  }
  if(installationBytes===undefined&&budget.installation!==undefined)
    fail('E_BUDGET','budget/installation','supply measured installationBytes')
  const shared=new Map<string,number>()
  let total=0
  const levels=docs.map(({resources,models,info})=>{
    const key=info.id+'@'+info.revision
    const runtime=resources.files.reduce((n,f)=>n+(f.runtime?f.bytes:0),0)
    total+=runtime
    let modelBytes=0
    for(const [name,b] of models){
      modelBytes+=b.length
      if(!shared.has(name))total+=b.length
      shared.set(name,b.length)
    }
    return {key,runtime,modelBytes,bytes:checked('level',runtime+modelBytes,key)}
  })
  return {installation:installationBytes===undefined?null:checked('installation',installationBytes),
    levels,models:shared.size,collection:checked('collection',total),budget}
}

export function guardOutput(path:string,source?:string){
  if(!path||/[\0\r\n\t]/.test(path))fail('E_PATH','out',path)
  path=resolve(path)
  const protectedRoots=['../production','production','public','dist','dist-test','tools',
    'player','engine','contracts','capabilities','node_modules','.git','../.git'].map(p=>resolve(p))
  if(source)protectedRoots.push(source)
  for(const root of protectedRoots){
    const rel=relative(root,path)
    if(rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel))fail('E_PATH','out',path+' protected')
  }
  let ancestor=dirname(path)
  while(!stat(ancestor)&&dirname(ancestor)!==ancestor)ancestor=dirname(ancestor)
  if(!stat(ancestor)?.isDirectory()||realpathSync(ancestor)!==ancestor)fail('E_PATH','out',ancestor)
}
function copy(source:ReturnType<typeof snapshot>,out:string){
  guardOutput(out,source.info.dir)
  if(stat(out))fail('E_EXISTS','out',out)
  checkLocation(out,source.level,source.models.size>0)
  const missing=new Map<string,Buffer>()
  for(const [name,model] of source.models){
    const path=resolve(out,'../../../models',name)
    guardOutput(path,source.info.dir)
    if(!stat(path))missing.set(path,model)
    else if(!bytes(path).equals(model))fail('E_HASH','models/'+name,'different existing model')
  }
  mkdirSync(dirname(out),{recursive:true})
  mkdirSync(out)
  for(const [path,b] of missing){
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,b,{flag:'wx'})
  }
  for(const [name,b] of source.data)writeFileSync(join(out,name),b,{flag:'wx'})
  const result=snapshot(out).info
  if(source.info.hash!==result.hash)fail('E_HASH','out',out)
  return result
}

export async function production(command:string,args:string[]){
  const flags=command==='validate'?['dir']:command==='diff'?['from','to']:
    command==='init'||command==='restore'?['from','out']:fail('E_ARGS','command',command)
  const values:Record<string,string>=Object.create(null)
  for(let i=0;i<args.length;i+=2){
    const key=args[i].slice(2),v=args[i+1]
    if(!args[i].startsWith('--')||!flags.includes(key)||values[key]||!v||v.startsWith('--')||/[\0\r\n\t]/.test(v))
      fail('E_ARGS','args/'+i,'expected '+flags.map(k=>'--'+k+' <dir>').join(' '))
    values[key]=resolve(v)
  }
  for(const key of flags)if(!values[key])fail('E_ARGS',key,'missing --'+key)
  try{
    if(command==='validate')return {command,...snapshot(values.dir).info}
    const src=snapshot(values.from)
    if(command==='diff'){
      const from=src.info,to=snapshot(values.to).info
      const names=new Set([...from.files,...to.files].map(f=>f.name))
      const changes=[...names].sort().map(name=>({name,
        before:from.files.find(f=>f.name===name)?.sha256??null,
        after:to.files.find(f=>f.name===name)?.sha256??null
      })).filter(c=>c.before!==c.after)
      return {command,from,to,changes,equal:from.hash===to.hash}
    }
    return {command,from:src.info.dir,...copy(src,values.out)}
  }catch(e){
    if(e instanceof Error&&e.message.startsWith('E_'))throw e
    fail('E_FILE',command,String(e))
  }
}
