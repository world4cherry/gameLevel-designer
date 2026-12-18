import {readFileSync as read,writeFileSync,existsSync,readdirSync,lstatSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const [pack,style,flag]=process.argv.slice(2)
assert(/^[a-z0-9-]+$/.test(pack)&&style&&flag==='--cc0-verified','仅在授权、来源、作者和文件经独立核对后登记：node review.mjs <pack> <style> --cc0-verified')
const sha=p=>createHash('sha256').update(read(p)).digest('hex'),dir='../'+pack,manifest=dir+'/source.json'
const m=JSON.parse(read(manifest,'utf8').replace(/^\uFEFF/,''))
assert(m.license==='CC0-1.0'&&m.author&&m.source&&m.pack)
const approvals=existsSync('approved.json')?JSON.parse(read('approved.json')):{}
assert(!approvals[pack],'E_IMMUTABLE: create a new pack key')
const files={};for(const file of readdirSync(dir+'/glb').filter(x=>x.endsWith('.glb')).sort()){
 const p=dir+'/glb/'+file;assert(lstatSync(p).isFile());files[file]=sha(p)
}
assert(Object.keys(files).length>0);approvals[pack]={manifest:sha(manifest),style,files};writeFileSync('approved.json',JSON.stringify(approvals,null,2)+'\n')
