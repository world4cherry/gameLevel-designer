import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
export function choose({style,pack,maxBytes,slots},assets){
 assert(Number.isSafeInteger(maxBytes)&&maxBytes>0&&Array.isArray(slots)&&slots.length>0&&slots.length<=32,'E_PLAN')
 const pool=assets.filter(r=>r.license==='CC0-1.0'&&(!style||style===r.style)&&(!pack||pack===r.pack))
 const selected=new Map(),placements=[],matches=[];let bytes=0
 for(const {keywords,exact=false,position,extent,bind,pivot='base',yaw=0,stretch} of slots){
  assert(typeof exact==='boolean'&&Array.isArray(keywords)&&keywords.length&&keywords.every(k=>typeof k==='string'&&k.trim()),'E_QUERY')
  const scale=n=>Number.isFinite(n)&&n>=.01&&n<=20
  assert(Array.isArray(position)&&position.length===3&&position.every(n=>Number.isFinite(n)&&Math.abs(n)<=30)&&scale(extent)&&
   Number.isFinite(yaw)&&Math.abs(yaw)<=360&&['base','top','center'].includes(pivot)&&
   (stretch===undefined||Array.isArray(stretch)&&stretch.length===3&&stretch.every(scale))&&
   (bind===undefined||typeof bind==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(bind)),'E_POSITION')
  const terms=keywords.map(k=>k.trim().toLowerCase())
  const fit=[]
  for(const asset of pool){
   const fields=[asset.id,...asset.tags,...asset.roles].map(v=>v.toLowerCase())
   if(!terms.every(k=>fields.some(f=>f.includes(k))))continue
   const partial=terms.filter(k=>!fields.includes(k))
   if(!exact||!partial.length)fit.push({asset,partial})
  }
  if(!fit.length)throw Error('E_NO_MATCH '+keywords)
  fit.sort((a,b)=>a.partial.length-b.partial.length||a.asset.bytes-b.asset.bytes||a.asset.triangles-b.asset.triangles)
  const pick=fit.find(({asset:r})=>selected.has(r.sha256)||bytes+r.bytes<=maxBytes)
  if(!pick)throw Error('E_BUDGET '+keywords)
  const best=pick.asset
  matches.push({asset:best.id,partial:pick.partial,tags:best.tags,roles:best.roles})
  if(!selected.has(best.sha256)){bytes+=best.bytes;selected.set(best.sha256,best)}
  placements.push({asset:best.id,position,extent,bind,pivot,yaw,stretch})
 }
 return {bytes,placements,matches,items:[...selected.values()].map(({id,source,license,bytes,size,sha256,suggestedCollider})=>({id,source,license,bytes,size,sha256,suggestedCollider}))}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const request=JSON.parse(readFileSync(process.argv[2],'utf8'))
 const result=choose(request,JSON.parse(readFileSync(new URL('assets.json',import.meta.url))).assets)
 for(const {sha256} of result.items){assert(/^[0-9a-f]{64}$/.test(sha256));assert.equal(createHash('sha256').update(readFileSync(new URL(`objects/${sha256}.glb`,import.meta.url))).digest('hex'),sha256)}
 console.log(JSON.stringify(result,null,2))
}
