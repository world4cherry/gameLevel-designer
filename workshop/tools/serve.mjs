import {existsSync,readFileSync} from 'node:fs'
import http from 'node:http'
import {gzipSync} from 'node:zlib'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {once} from 'node:events'
import assert from 'node:assert/strict'

// Fetch bad ports above the well-known range (https://fetch.spec.whatwg.org/#port-blocking).
// Windows can allocate consecutive low ports. Let the OS choose again only
// when necessary; guessing a high port can hit an excluded range (EACCES).
const blockedPorts=new Set([
 1719,1720,1723,2049,3659,4045,4190,5060,5061,6000,6566,
 6665,6666,6667,6668,6669,6679,6697,10080
])
async function keepBinding(server,port){
 if(port>=1024&&!blockedPorts.has(port))return true
 const closed=once(server,'close')
 server.close()
 await closed
 return false
}

// A user-specified port is never changed. No navigation or trial is retried.
export async function browserReady(server,requested=0){
 await once(server,'listening')
 const address=server.address()
 if(requested!==0||!address||typeof address==='string')return
 if(await keepBinding(server,address.port))return
 const limit=12
 for(let attempt=1;attempt<=limit;attempt++){
  try{
   server.listen(0,address.address)
   await once(server,'listening')
  }catch(error){
   if(error.code!=='EADDRINUSE'||attempt===limit)throw error
   continue
  }
  if(await keepBinding(server,server.address().port))return
 }
 throw Error('E_SERVER /port no usable dynamic port after '+limit+' rebinds')
}

export function preview(build,port=0,first,indexHtml,navigation,levelRoot) {
 const navPath=resolve(build,'navigation.json')
 const levels=resolve(existsSync(navPath)?resolve(build,'levels'):levelRoot||process.env.LEVELS||(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'data/levels':'../production/levels'))
 const scoped=navigation!==undefined||existsSync(navPath)
 if(!scoped&&existsSync(resolve(build,'levels')))throw Error('E_MISSING /navigation.json')
 const nav=scoped?(navigation??JSON.parse(readFileSync(navPath,'utf8'))):undefined
 const allowed=new Set()
 function refresh(){
  for(const {id,revision} of nav?.entries??[]){
   const base='/levels/'+id+'/'+revision+'/'
   allowed.add(base+'level.json')
   const art=resolve(levels,id,String(revision),'art.json')
   if(existsSync(art)){
     allowed.add(base+'art.json')
     for(const m of JSON.parse(readFileSync(art,'utf8')).assets)allowed.add('/models/'+m.sha256+'.glb')
   }
  }
 }
 return http.createServer(async(req,res)=>{
  if(req.url==='/'&&first){res.writeHead(302,{Location:'/?id='+first[0]+'&v='+first[1]});return res.end()}
  if(!(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__)&&req.url==='/'&&process.env.SHOWCASE==='1'){res.writeHead(302,{Location:'/?id=gallery&v=1'});return res.end()}
  const path=new URL(req.url,'http://localhost').pathname
  const level=/^\/levels\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}\/\d+\/(level|art)\.json$/.test(path)
  const model=/^\/models\/[0-9a-f]{64}\.glb$/.test(path)
  if(path==='/navigation.json'){
   res.setHeader('Cache-Control','no-store')
   if(!scoped){res.writeHead(200,{'X-Navigation-Mode':'legacy'});return res.end()}
   if(!navigation&&!existsSync(navPath)){res.writeHead(410);return res.end()}
   res.writeHead(200,{'Content-Type':'application/json'})
   return res.end(JSON.stringify(nav))
  }
  if(scoped&&(model||level)&&!allowed.has(path)){
   try{refresh()}catch{res.writeHead(410);return res.end()}
  }
  if(scoped&&(model||level)&&!allowed.has(path)){res.writeHead(404);return res.end()}
  const file=model?resolve(levels,'..',path.slice(1)):level?resolve(levels,path.slice(8)):path==='/'?resolve(build,'index.html'):/^\/assets\/[\w.-]+$/.test(path)?resolve(build,path.slice(1)):null
  try{
   if(!file)throw Error()
   let bytes=path==='/'&&indexHtml!==undefined?Buffer.from(indexHtml):await readFile(file)
   if(req.headers['accept-encoding']?.includes('gzip')){
    bytes=gzipSync(bytes);res.setHeader('Content-Encoding','gzip');res.setHeader('Vary','Accept-Encoding')
   }
   res.writeHead(200,{'Content-Type':({'js':'text/javascript','css':'text/css','json':'application/json','html':'text/html; charset=utf-8'})[file.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store'})
   res.end(bytes)
  }catch{res.writeHead(404);res.end('Not found')}
 }).listen(port,'127.0.0.1')
}
if(!(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__)){
const base=Number(process.env.PORT??4183)
const cli=process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url
if(cli && process.argv[2]==='--play'){
 const selection=process.argv[3]
 assert(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}@[1-9][0-9]*$/.test(selection),'--play <id>@<revision>')
 const server=preview('dist',base,selection.split('@'))
 await browserReady(server,base)
 console.log('http://127.0.0.1:'+server.address().port+'/')
}else if(cli){
 for(const [port,build] of [[base,'dist'],[base+1,'dist-test']]){
  if(process.argv[2]!=='--check'){
   const live=preview(build,port)
   await browserReady(live,port)
   console.log(`${build}: http://127.0.0.1:${live.address().port}/`)
   continue
  }
  const server=preview(build)
  try{
   await browserReady(server)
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
}
