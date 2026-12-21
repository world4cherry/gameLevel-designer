import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
export function choose({style,pack,maxBytes,slots},assets){
 assert(Number.isSafeInteger(maxBytes)&&maxBytes>0&&slots?.length>0&&slots.length<=32,'E_PLAN')
 const pool=assets.filter(r=>r.license==='CC0-1.0'&&(!style||style===r.style)&&(!pack||pack===r.pack))
 const selected=new Map(),placements=[];let bytes=0
 for(const {keywords,position,extent,bind,pivot='base',yaw=0,stretch} of slots){
  assert(Array.isArray(keywords)&&keywords.length&&keywords.every(k=>typeof k==='string'&&k.length>0),'E_QUERY')
  assert(position?.length===3&&position.every(Number.isFinite)&&extent>0&&extent<=20,'E_POSITION')
  const fit=pool.filter(r=>keywords.every(k=>[r.id,...r.tags,...r.roles].some(f=>f.includes(k.toLowerCase()))))
  if(!fit.length)throw Error('E_NO_MATCH '+keywords)
  const score=r=>keywords.reduce((n,k)=>n+(r.tags.includes(k)||r.id===k?10:0),0)
  fit.sort((a,b)=>score(b)-score(a)||a.bytes-b.bytes||a.triangles-b.triangles)
  const best=fit.find(r=>selected.has(r.sha256)||bytes+r.bytes<=maxBytes)
  if(!best)throw Error('E_BUDGET '+keywords)
  if(!selected.has(best.sha256)){bytes+=best.bytes;selected.set(best.sha256,best)}
  placements.push({asset:best.id,position,extent,bind,pivot,yaw,stretch})
 }
 return {bytes,placements,items:[...selected.values()].map(({id,source,license,bytes,size,sha256,suggestedCollider})=>({id,source,license,bytes,size,sha256,suggestedCollider}))}
}
if(pathToFileURL(process.argv[1]).href===import.meta.url){
 const request=JSON.parse(readFileSync(process.argv[2],'utf8'))
 const result=choose(request,JSON.parse(readFileSync(new URL('assets.json',import.meta.url))).assets)
 for(const {sha256} of result.items){assert(/^[0-9a-f]{64}$/.test(sha256));assert.equal(createHash('sha256').update(readFileSync(new URL(`objects/${sha256}.glb`,import.meta.url))).digest('hex'),sha256)}
 console.log(JSON.stringify(result,null,2))
}
