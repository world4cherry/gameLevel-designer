import http from 'node:http'
import {gzipSync} from 'node:zlib'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const levels=resolve(process.env.LEVELS || '../production/levels')
const base=Number(process.env.PORT??4183)
export function preview(build,port=0) {
 return http.createServer(async(req,res)=>{
  if(req.url==='/'&&process.env.SHOWCASE==='1'){res.writeHead(302,{Location:'/?id=gallery&v=1'});return res.end()}
  const path=new URL(req.url,'http://localhost').pathname
  const level=/^\/levels\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}\/\d+\/(level|art)\.json$/.test(path)
  const model=/^\/models\/[0-9a-f]{64}\.glb$/.test(path)
  const file=model?resolve(levels,'..',path.slice(1)):level?resolve(levels,path.slice(8)):path==='/'?resolve(build,'index.html'):/^\/assets\/[\w.-]+$/.test(path)?resolve(build,path.slice(1)):null
  try{
   if(!file)throw Error()
   let bytes=await readFile(file)
   if(req.headers['accept-encoding']?.includes('gzip')){
    bytes=gzipSync(bytes);res.setHeader('Content-Encoding','gzip');res.setHeader('Vary','Accept-Encoding')
   }
   res.writeHead(200,{'Content-Type':({'js':'text/javascript','css':'text/css','json':'application/json','html':'text/html; charset=utf-8'})[file.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store'})
   res.end(bytes)
  }catch{res.writeHead(404);res.end('Not found')}
 }).listen(port,'127.0.0.1')
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
 for(const [port,build] of [[base,'dist'],[base+1,'dist-test']]){
  if(process.argv[2]!=='--check'){
   preview(build,port).on('listening',()=>console.log(`${build}: http://127.0.0.1:${port}/`))
   continue
  }
  const server=preview(build)
  try{
   await once(server,'listening')
   const get=async(path,status=200)=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+path)
    assert.equal(response.status,status,path)
    return response
   }
   const html=await (await get('/')).text()
   const files=[...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1])
   assert(files.some(f=>f.endsWith('.js')))
   for(const file of files) await (await get(file)).arrayBuffer()
   const prefix='/levels/'+process.argv[3]+'/'
   const level=await (await get(prefix+'level.json')).json()
   assert.equal(level.id+'/'+level.revision,process.argv[3])
   if(level.scene.art){
    const art=await (await get(prefix+'art.json')).json()
    for(const asset of art.assets) assert.equal((await (await get('/models/'+asset.sha256+'.glb')).arrayBuffer()).byteLength,asset.bytes)
   }
   for(const file of ['solution.json','acceptance.json','layout.json']) await get(prefix+file,404)
   console.log(build,'OK')
  }finally{server.close()}
 }
}
