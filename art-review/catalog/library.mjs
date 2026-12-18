import {NodeIO,getBounds} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {unzipSync} from 'fflate'
import {createHash} from 'node:crypto'
import {readFileSync as read,writeFileSync as write,readdirSync,mkdirSync,existsSync,lstatSync} from 'node:fs'
import {posix,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
const hash=b=>createHash('sha256').update(b).digest('hex')
const json=p=>JSON.parse(read(p,'utf8').replace(/^\uFEFF/,''))
const slug=s=>s.normalize('NFKD').replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
const index='assets.json',rows=existsSync(index)?json(index).assets:[]
const tags=json('tags.json')
const [op,...args]=process.argv.slice(2)
const content=id=>`objects/${id}.glb`
function embed(b,archive,file){
 const len=b.readUInt32LE(12),doc=JSON.parse(b.subarray(20,20+len).toString());let bin=b.subarray(28+len)
 assert(b.readUInt32LE(0)===0x46546c67&&b.readUInt32LE(4)===2&&b.readUInt32LE(8)===b.length,'E_FORMAT')
 assert(doc.buffers.length===1&&!doc.buffers[0].uri,'E_BUFFER')
 let changed=false
 for(const image of doc.images??[]){if(!image.uri)continue
  assert(archive&&/^Textures\/[\w.-]+\.png$/.test(image.uri),'E_EXTERNAL_TEXTURE '+file)
  const bytes=archive[posix.join(posix.dirname(file),image.uri)];assert(bytes,'E_TEXTURE')
  image.bufferView=doc.bufferViews.push({buffer:0,byteOffset:bin.length,byteLength:bytes.length})-1
  image.mimeType='image/png';delete image.uri
  bin=Buffer.concat([bin,bytes,Buffer.alloc((4-bytes.length%4)%4)]);changed=true
 }
 if(!changed)return b
 doc.buffers[0].byteLength=bin.length
 const text=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((4-text.length%4)%4,32),head=Buffer.from(b.subarray(0,20)),bh=Buffer.alloc(8)
 head.writeUInt32LE(28+text.length+pad.length+bin.length,8);head.writeUInt32LE(text.length+pad.length,12);bh.writeUInt32LE(bin.length);bh.write('BIN\0',4)
 return Buffer.concat([head,text,pad,bh,bin])
}
async function add(pack,file,bytes,meta,archive){
 const stem=slug(basename(file,'.glb')),id=`${pack}/${stem}@${meta.version??1}`
 assert(/^[a-z0-9-]+\/[a-z0-9-]+@[1-9]\d*$/.test(id),'E_ID '+id)
 assert(meta.license==='CC0-1.0'&&meta.author&&/^https:\/\//.test(meta.source)&&meta.proof,'E_LICENSE '+id)
 const data=embed(bytes,archive,file),sha256=hash(data)
 const old=rows.find(x=>x.id===id)
 if(old){assert(old.sha256===sha256&&old.source===meta.source&&old.original===file,'E_IMMUTABLE '+id);rows.splice(rows.indexOf(old),1)}
 const doc=await io.readBinary(data),root=doc.getRoot(),scene=root.getDefaultScene()??root.listScenes()[0];assert(scene,'E_SCENE')
 const {min,max}=getBounds(scene);const size=max.map((x,i)=>+(x-min[i]).toFixed(6)),origin=min.map((x,i)=>+((x+max[i])/2).toFixed(6));assert(size.every(Number.isFinite)&&Math.max(...size)>0,'E_BOUNDS')
 const tris=root.listMeshes().flatMap(m=>m.listPrimitives()).reduce((t,p)=>t+Math.floor((p.getIndices()??p.getAttribute('POSITION')).getCount()/3),0)
 const labels=[...new Set([...(meta.tags??[]),...(tags[pack]??[]),...stem.split('-'),...Object.entries(tags.words).flatMap(([re,words])=>new RegExp(re).test(stem)?words:[])])]
 const dynamic=labels.some(x=>['可移动','餐具','玩具','食品','书本','球'].includes(x))
 const entry={id,pack,version:meta.version??1,style:meta.style,author:meta.author,license:meta.license,source:meta.source,proof:meta.proof,original:file,inputHash:hash(bytes),sha256,bytes:data.length,triangles:tris,size,center:origin,units:'gltf metres; verify physical scale',tags:labels,roles:dynamic?['prop','decoration']:['decoration'],suggestedCollider:labels.includes('球')?'ball':'box',animations:root.listAnimations().length}
 if(!existsSync(content(sha256)))write(content(sha256),data,{flag:'wx'})
 rows.push(entry)
}
function check(){const ids=new Set();for(const r of rows){assert(!ids.has(r.id)&&r.license==='CC0-1.0'&&/^[0-9a-f]{64}$/.test(r.sha256)&&r.proof&&r.source&&r.author,'E_RECORD '+r.id);ids.add(r.id);const p=content(r.sha256);assert(!lstatSync(p).isSymbolicLink()&&hash(read(p))===r.sha256,'E_HASH '+r.id)}}
if(op==='build'){
 mkdirSync('objects',{recursive:true})
 for(const pack of args){
  assert(/^[a-z0-9-]+$/.test(pack),'E_PACK')
  if(pack.startsWith('kenney-')){
   const kit=pack.slice(7)+'-kit',zip=read(`../${kit}.zip`),archive=unzipSync(zip),candidate=json('../candidates.json').find(c=>c.archive===kit+'.zip')
   assert(candidate.sha256===hash(zip)&&Buffer.from(archive['License.txt']).toString().includes('CC0'),'E_PROOF')
   for(const {path} of candidate.models)await add(pack,path,Buffer.from(archive[path]),{source:candidate.source,author:'Kenney',license:'CC0-1.0',proof:`../${kit}-license.txt`,style:'low-poly'},archive)
  }else{
   const dir='../'+pack,m=json(dir+'/source.json'),approved=json('approved.json')[pack]
   assert(approved&&approved.manifest===hash(read(dir+'/source.json')),'E_REVIEW '+pack)
   for(const file of readdirSync(dir+'/glb').filter(x=>x.endsWith('.glb')).sort()){
    const p=dir+'/glb/'+file;assert(!lstatSync(p).isSymbolicLink());const bytes=read(p);assert.equal(approved.files[file],hash(bytes),'E_NOT_APPROVED '+file)
    await add(pack,file,bytes,{...m,...m.items?.[file],proof:dir+'/source.json',style:approved.style})
   }
  }
  console.log(pack,rows.filter(r=>r.pack===pack).length)
 }
 check();rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);write(index,JSON.stringify({schemaVersion:1,assets:rows},null,2)+'\n')
}else if(op==='check'){assert(rows.length);check();console.log('verified',rows.length)}
else if(op==='search'){
 const [query='',pack='*',maxBytes='Infinity',limit=12]=args
 const tokens=query.toLowerCase().split(/\s+/).filter(Boolean)
 const result=rows.filter(r=>(pack==='*'||pack===r.pack)&&r.bytes<=Number(maxBytes)).map(r=>{
 const fields=[r.id,r.style,...r.tags,...r.roles];const scores=tokens.map(t=>fields.includes(t)?5:fields.some(x=>x.includes(t))?1:0);return {r,score:scores.includes(0)?-1:scores.reduce((a,b)=>a+b,0)}
 }).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score||a.r.bytes-b.r.bytes).slice(0,Number(limit)).map(x=>x.r)
 console.log(JSON.stringify(result,null,2))
}else throw Error('build <pack...> | check | search "关键词" [pack|*] [maxBytes] [limit]')
