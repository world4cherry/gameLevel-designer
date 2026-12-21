import {existsSync,readFileSync} from 'node:fs'
import http from 'node:http'
import {gzipSync} from 'node:zlib'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {once} from 'node:events'
import {randomInt} from 'node:crypto'

// Windows can allocate a low port (e.g. 6666) that browsers refuse before
// loading a page. Finalize a dynamic binding before anyone sees the URL.
// A user-specified port is never changed. No navigation or trial is retried.
export async function browserReady(server,requested=0){
 await once(server,'listening')
 const address=server.address()
 if(requested!==0||!address||typeof address==='string'||address.port>=16384)return
 const closed=once(server,'close')
 server.close()
 await closed
 for(let attempt=1;attempt<=12;attempt++){
  try{
   server.listen(randomInt(49152,65536),address.address)
   await once(server,'listening')
   return
  }catch(error){
   if(error.code!=='EADDRINUSE'||attempt===12)throw error
  }
 }
}

export function preview(build,port=0,first,indexHtml,navigation,levelRoot) {
 const navPath=resolve(build,'navigation.json')
 const levels=resolve(existsSync(navPath)?resolve(build,'levels'):levelRoot||process.env.LEVELS||'data/levels')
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
