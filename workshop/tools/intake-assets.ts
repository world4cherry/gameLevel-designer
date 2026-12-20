import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'
import pins from './intake-pins.json'

// Hashes belong to the approved catalogue version, outside the author's data.
// Pin the conversion records as well as the output bytes. The original Kenney
// archives are not part of the offline package.
export const digest=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')
type Asset={id:string,sha256:string,license:string,bytes:number}
type RecordRow=Asset & {
  version:number,inputHash:string,proof:keyof typeof pins,source:string,original:string,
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
  if(!entry?.isFile()||realpathSync(file)!==file)throw Error(code+' '+file+' missing or redirected')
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
    if(row.proof==='../quaternius/source.json'){
      prove('../quaternius/License.txt')
      prove('../quaternius/files.json')
    }
    prove(row.proof.endsWith('.txt')?'../candidates.json':'approved.json')
    const model=exact(resolve(root,'objects',row.sha256+'.glb'),row.sha256,'E_HASH')
    if(model.length!==row.bytes)throw Error('E_HASH '+row.id+' bytes '+model.length)
    checkGlb(model,row.id)
    const {id,version,source,author,original,inputHash,sha256,bytes,license,proof,size,center,suggestedCollider}=row
    return {id,version,source,author,original,inputHash,sha256,bytes,license,proof,proofHash:pins[proof],
      conversion:inputHash===sha256?'identity':'embed PNG',size,center,suggestedCollider}
  }
  return {entries,verify}
}
export function auditCatalog(root:string){
  const {entries,verify}=approvedCatalog(root)
  const models=new Map<string,number>()
  for(const row of entries){
    verify(row)
    models.set(row.sha256,row.bytes)
  }
  return {assets:entries.length,models:models.size,bytes:[...models.values()].reduce((n,b)=>n+b,0)}
}
