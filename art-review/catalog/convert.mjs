// Offline preparation of approved Grab3D GLBs. Never touches an input file.
// node convert.mjs <raw> <new output>   (Node 24, sharp 0.34.5)
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const [src,dest]=process.argv.slice(2)
assert.equal(sharp.versions.sharp,'0.34.5')
const digest=b=>createHash('sha256').update(b).digest('hex')
const pins=JSON.parse(fs.readFileSync(new URL('../../workshop/tools/intake-pins.json',import.meta.url)))
const proof=fs.readFileSync(new URL('approved.json',import.meta.url))
assert.equal(digest(proof),pins['approved.json'],'E_PROOF approved.json')
const originals=new Map(JSON.parse(proof).approved.filter(row=>!row.part)
 .map(row=>[row.original.split('/').at(-1),row]))
const queue=fs.readdirSync(src).filter(n=>n.endsWith('.glb')).sort()
assert.deepEqual(queue,[...originals.keys()].sort(),'E_PROOF raw inventory')
fs.mkdirSync(dest,{recursive:true})
assert.equal(fs.readdirSync(dest).length,0,'E_EXISTS output directory must be empty')
sharp.concurrency(1)
async function convert(name){
 const b=fs.readFileSync(join(src,name))
 const row=originals.get(name)
 assert.equal(digest(b),row.inputHash,'E_HASH input '+name)
 const n=b.readUInt32LE(12)
 const g=JSON.parse(b.subarray(20,20+n))
 assert(b.toString('ascii',0,4)==='glTF'&&b.readUInt32LE(8)===b.length&&g.buffers.length===1)
 assert(g.nodes.some(node=>node.extras?.license==='CC0-1.0'))
 const base=new Set(g.materials.flatMap(m=>[m.pbrMetallicRoughness?.baseColorTexture?.index,m.emissiveTexture?.index])
    .filter(i=>i!=null).map(i=>g.images[g.textures[i].source].bufferView))
 const textures=new Set(g.images.map(image=>image.bufferView))
 const parts=[]
 let length=0
 for(const [i,v] of g.bufferViews.entries()){
   const at=n+28+(v.byteOffset??0)
   let bytes=b.subarray(at,at+v.byteLength)
   assert(bytes.length===v.byteLength)
   if(textures.has(i)){
    const size=base.has(i)?512:256
    bytes=await sharp(bytes).resize({width:size,height:size,fit:'inside',withoutEnlargement:true})
      .jpeg({quality:87,chromaSubsampling:'4:4:4'}).toBuffer()
   }
   v.byteOffset=length;v.byteLength=bytes.length
   const pad=(4-bytes.length%4)%4
   parts.push(bytes,Buffer.alloc(pad));length+=bytes.length+pad
 }
 g.buffers[0].byteLength=length
 const json=Buffer.from(JSON.stringify(g))
 const jl=Math.ceil(json.length/4)*4
 const head=Buffer.alloc(20),bin=Buffer.alloc(8)
 b.copy(head,0,0,20);head.writeUInt32LE(jl+28+length,8);head.writeUInt32LE(jl,12)
 bin.writeUInt32LE(length);bin.write('BIN',4)
 const converted=Buffer.concat([head,json,Buffer.alloc(jl-json.length,32),bin,...parts])
 assert.equal(digest(converted),row.sha256,'E_HASH converted '+name)
 fs.writeFileSync(join(dest,name),converted,{flag:'wx'})
}
const count=queue.length
await Promise.all(Array.from({length:4},async()=>{while(queue.length)await convert(queue.pop())}))
console.log('Converted',count)
