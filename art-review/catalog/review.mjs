// Local catalogue browser. Serve only the viewer, bundled Three.js and approved models.
import http from 'node:http'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {buildSync} from '../../workshop/node_modules/esbuild/lib/main.js'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('.',import.meta.url))
const read=name=>readFileSync(resolve(root,name))
const digest=b=>createHash('sha256').update(b).digest('hex')
const pins=JSON.parse(read('../../workshop/tools/intake-pins.json'))
const files=new Map()
for(const name of ['assets.json','approved.json','grab3d.json']){
 const data=read(name)
 assert.equal(digest(data),pins[name])
 files.set('/'+name,['application/json',data])
}
const approved=new Set(JSON.parse(files.get('/assets.json')[1]).assets.map(x=>x.sha256))
const bundle=buildSync({entryPoints:[resolve(root,'viewer.js')],write:false,bundle:true,format:'esm',platform:'browser',
 nodePaths:[resolve(root,'../../workshop/node_modules')],minify:true})
files.set('/',['text/html; charset=utf-8',read('viewer.html')])
files.set('/viewer.js',['text/javascript',bundle.outputFiles[0].contents])
export function serve(port=0){
 return http.createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob:; frame-ancestors 'none'")
  const url=req.url
  if(req.method==='GET'&&files.has(url)){
   const [type,b]=files.get(url)
   return res.writeHead(200,{'Content-Type':type}).end(b)
  }
  const sha=/^\/objects\/([0-9a-f]{64})\.glb$/.exec(url)?.[1]
  if(req.method==='GET'&&approved.has(sha)){
   try{
    const b=read('objects/'+sha+'.glb')
    if(digest(b)===sha)return res.writeHead(200,{'Content-Type':'model/gltf-binary'}).end(b)
   }catch{}
   return res.writeHead(409).end()
  }
  res.writeHead(404).end()
 }).listen(port,'127.0.0.1')
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const server=serve(Number(process.argv[2]??4196))
 server.once('listening',()=>console.log('http://127.0.0.1:'+server.address().port))
}
