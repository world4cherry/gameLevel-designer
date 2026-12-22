import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'
import pins from './intake-pins.json'

// Hashes belong to the approved catalogue version, outside the author's data.
// Pin the conversion records as well as the output bytes. The original Grab3D
// archives are not part of the offline package.
export const digest=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')
type Asset={id:string,sha256:string,license:string,bytes:number}
type RecordRow=Asset & {
  pack:string,style:string,conversion:string,version:number,inputHash:string,proof:keyof typeof pins,source:string,original:string,
  size:number[],center:number[],units:string,suggestedCollider:string,author:string
}
export function checkGlb(b:Buffer,id:string){
  const error=(field:string):never=>{throw Error('E_GLB /models/'+id+'/'+field+' expected embedded GLB 2.0')}
  if(b.length<28||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||
     b.readUInt32LE(8)!==b.length||b.toString('ascii',16,20)!=='JSON')error('header')
  const n=b.readUInt32LE(12),offset=28+n
  if(n%4||offset>b.length||b.readUInt32LE(n+20)!==b.length-offset||
     b.toString('ascii',24+n,offset)!=='BIN\0')error('chunks')
  let doc
  try{doc=JSON.parse(b.toString('utf8',20,n+20))}
  catch{error('json')}
  const length=doc?.buffers?.[0]?.byteLength
  if(doc?.asset?.version!=='2.0'||doc.buffers?.length!==1||!Number.isSafeInteger(length)||
    length<=0||length>b.length-offset||b.length-offset-length>3)error('buffers')
  if(/"uri":/.test(JSON.stringify(doc)))error('uri')
  for(const [i,view] of (doc.bufferViews??[]).entries()){
    const at=view.byteOffset??0
    if(view.buffer!==0||!Number.isSafeInteger(at)||at<0||!Number.isSafeInteger(view.byteLength)||
       view.byteLength<=0||at+view.byteLength>length)error('bufferViews/'+i)
  }
  for(const [i,image] of (doc.images??[]).entries()){
    if(!Number.isInteger(image.bufferView)||!doc.bufferViews?.[image.bufferView]||
      !['image/png','image/jpeg'].includes(image.mimeType))error('images/'+i)
  }
}

function exact(file:string,expected:string,code:string){
  const entry=lstatSync(file,{throwIfNoEntry:false})
  if(!entry?.isFile()||entry.nlink!==1||realpathSync(file)!==file)throw Error(code+' '+file+' missing or redirected')
  const raw=readFileSync(file),actual=digest(raw)
  if(actual!==expected)throw Error(code+' '+file+' expected '+expected+' got '+actual)
  return raw
}
export function approvedCatalog(root:string){
  const entries:RecordRow[]=JSON.parse(exact(resolve(root,'assets.json'),pins['assets.json'],'E_CATALOG').toString()).assets
  const checked=new Set<string>()
  function prove(file:keyof typeof pins){
    if(!checked.has(file)){
      exact(resolve(root,file),pins[file],'E_PROOF')
      checked.add(file)
    }
  }
  function verify(asset:Asset){
    const row=entries.find(r=>r.id===asset.id)
    if(!row||row.sha256!==asset.sha256||asset.bytes!==row.bytes||asset.license!==row.license||
       row.license!=='CC0-1.0'||!row.id.endsWith('@'+row.version)||!/^[a-f0-9]{64}$/.test(row.inputHash)||
       row.size.length!==3||row.size.some(n=>!Number.isFinite(n)||n<=0)||
       row.center.length!==3||!row.center.every(Number.isFinite)||row.units!=='gltf metres; verify physical scale'||
       !['box','ball'].includes(row.suggestedCollider)||!Object.hasOwn(pins,row.proof))
      throw Error('E_ASSET '+asset.id+' expected approved ID, version, dimensions and digest')
    prove(row.proof)
    prove('approved.json')
    const model=exact(resolve(root,'objects',row.sha256+'.glb'),row.sha256,'E_HASH')
    if(model.length!==row.bytes)throw Error('E_HASH '+row.id+' bytes '+model.length)
    checkGlb(model,row.id)
    const {id,version,source,author,original,inputHash,sha256,bytes,license,proof,size,center,suggestedCollider}=row
    return {id,version,source,author,original,inputHash,sha256,bytes,license,proof,proofHash:pins[proof],
      conversion:row.conversion,size,center,suggestedCollider}
  }
  return {entries,verify}
}
type Relation={slug:string,pack:string,page:string,kit:string}
type Conversion=Pick<RecordRow,'id'|'original'|'inputHash'|'sha256'|'conversion'> & {part?:{source:string}}

// Check the joins as well as the file hashes. A new lock must not be able to
// promote unrelated URLs or give an extracted mesh a different parent GLB.
export function checkOrigins(entries:RecordRow[],proof:{license:string,terms:string,records:Relation[]},
  log:{license:string,approved:Conversion[]}){
  const fail=(id:string):never=>{throw Error('E_PROOF /catalog/'+id+' inconsistent Grab3D provenance')}
  const origins=new Map<string,Relation>(),links=new Set<string>()
  if(proof.license!=='CC0-1.0'||log.license!==proof.license||proof.terms!=='https://grab3d.com/license/')fail('license')
  for(const row of proof.records){
    const {slug,page,pack,kit}=row,link=kit+'#'+slug,prior=origins.get(slug)
    if(!/^https:\/\/grab3d\.com\/models\/[a-z0-9-]+\/[a-z0-9-]+\/$/.test(page)||!page.endsWith('/'+slug+'/')||
      !/^[a-z0-9-]+$/.test(slug)||!/^([a-z0-9-]+)$/.test(pack)||
      kit!==(pack==='grab3d'?page:'https://grab3d.com/kits/'+pack+'/')||links.has(link)||prior&&prior.page!==page)fail(slug)
    links.add(link)
    if(!prior||prior.pack==='grab3d')origins.set(slug,row)
  }
  const conversions=new Map(log.approved.map(row=>[row.id,row]))
  const assets=new Map(entries.map(row=>[row.id,row]))
  if(assets.size!==entries.length||conversions.size!==log.approved.length||conversions.size!==assets.size)fail('ids')
  const full=new Map<string,RecordRow>()
  for(const row of entries){
    const rec=conversions.get(row.id),part=rec?.part
    const slug=row.id.split('/')[1]?.split('@')[0],base=part?.source??slug,origin=origins.get(base)
    if(!rec||!origin||!/^([a-z0-9-]+)$/.test(slug)||row.id!==row.pack+'/'+slug+'@'+row.version||
      row.pack!==(part?'cozy-parts':origin.pack)||row.source!==origin.page||row.author!=='Grab3D'||
      row.style!=='cozy'||row.proof!=='grab3d.json'||row.license!==proof.license||
      row.original!=='https://grab3d.com/dl/'+base+'/'+base+'.glb'||row.original!==rec.original||
      row.conversion!==(part?'texture-resize + mesh extraction':'texture-resize')||
      row.conversion!==rec.conversion||row.inputHash!==rec.inputHash||row.sha256!==rec.sha256)fail(row.id)
    if(!part)full.set(slug,row)
  }
  if(full.size!==origins.size||new Set([...full.values()].map(a=>a.inputHash)).size!==full.size)fail('originals')
  for(const {part,id,inputHash} of conversions.values())
    if(part&&full.get(part.source)?.inputHash!==inputHash)fail(id)
}
export function auditCatalog(root:string){
  const {entries,verify}=approvedCatalog(root)
  const proof=(name:'grab3d.json'|'approved.json')=>JSON.parse(exact(resolve(root,name),pins[name],'E_PROOF').toString())
  checkOrigins(entries,proof('grab3d.json'),proof('approved.json'))
  const names=readdirSync(resolve(root,'objects'))
  const expected=new Set(entries.map(r=>r.sha256+'.glb'))
  if(expected.size!==entries.length||names.length!==expected.size||names.some(name=>!expected.has(name)))
    throw Error('E_CATALOG /objects missing, duplicate or unlisted models')
  const models=new Map<string,number>()
  for(const row of entries){
    verify(row)
    models.set(row.sha256,row.bytes)
  }
  return {assets:entries.length,models:models.size,bytes:[...models.values()].reduce((n,b)=>n+b,0)}
}
