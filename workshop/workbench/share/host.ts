import {createServer,type Server,type ServerResponse} from 'node:http'
import {resolve,extname} from 'node:path'
import {isIPv4} from 'node:net'
import {file,sha} from '../catalog/manifest'
import type {createCatalog} from '../catalog'

export type Catalog=Awaited<ReturnType<typeof createCatalog>>
const types:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json',
  '.wasm':'application/wasm','.glb':'model/gltf-binary','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'}
export function send(res:ServerResponse,name:string,body:Buffer|string,status=200){
  res.writeHead(status,{'Content-Type':types[extname(name)]??'text/plain; charset=utf-8',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'})
  res.end(body)
}
export function legacyNavigation(res:ServerResponse){
  res.setHeader('X-Navigation-Mode','legacy')
  return send(res,'navigation.json','')
}
export async function listen(server:Server,host:string,port:number){
  const modulePath='../../tools/serve.mjs'
  const {browserReady}=await import(modulePath)
  server.listen(port,host)
  await browserReady(server,port)
  const addr=server.address()
  if(!addr||typeof addr==='string')throw Error('启动本机站点失败')
  return 'http://'+host+':'+addr.port
}
export function siteFile(c:Catalog,path:string){
  const hash=c.files.get(path)
  if(!hash)throw Error('未知站点文件')
  const data=file(resolve(c.siteRoot,path))
  if(sha(data)!==hash)throw Error('运行文件变化，请重新核对')
  return data
}
export function privateIP(ip:string){
  return isIPv4(ip)&&/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip)
}

// This listener has no management or diagnostic routes. Static files are
// restricted to the runtime dependencies of the explicitly published group.
export async function shareHost(c:Catalog,ip:string,port:number){
  const entries=c.entries.filter(e=>e.group==='current'&&e.playable&&!e.errors.length)
  const paths=new Set<string>()
  for(const name of c.files.keys()){
    if(/^assets\/[\w.-]+\.(js|css|wasm)$/.test(name)||name==='index.html'||name==='navigation.json')paths.add(name)
  }
  for(const entry of entries){
    const folder='levels/'+entry.id+'/'+entry.revision+'/'
    paths.add(folder+'level.json')
    if(c.files.has(folder+'art.json')){
      paths.add(folder+'art.json')
      for(const asset of JSON.parse(siteFile(c,folder+'art.json').toString()).assets)
        paths.add('models/'+asset.sha256+'.glb')
    }
  }
  const server=createServer((req,res)=>{
    try{
      const url=new URL(req.url!,origin)
      const root='/play/'+c.siteHash+'/'
      const name=url.pathname===root?'index.html':url.pathname.slice(1)
      if(req.method!=='GET'||req.headers.host!==new URL(origin).host)throw Error()
      if(name==='navigation.json'&&!paths.has(name))return legacyNavigation(res)
      if(!paths.has(name))throw Error()
      const key=(!url.search&&entries[0]?.submission?.defaultKey)||url.searchParams.get('id')+'@'+url.searchParams.get('v')
      if(name==='index.html'&&(url.pathname!==root||!entries.some(e=>e.key===key)))throw Error()
      send(res,name,siteFile(c,name))
    }catch{send(res,'','该试玩版本未开放或已下架',404)}
  })
  const origin=await listen(server,ip,port)
  async function urlFor(key:string){
    if(!privateIP(ip))throw Error('请先配置另一台设备可达的局域网地址')
    const e=entries.find(entry=>entry.key===key)
    if(!e)throw Error('仅当前正式候选可分享')
    await c.verify(key)
    const url=origin+'/play/'+c.siteHash+'/?id='+e.id+'&v='+e.revision+(e.submission?'&nav=1':'')
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(3000)})
    if(!response.ok||sha(Buffer.from(await response.arrayBuffer()))!==c.files.get('index.html'))
      throw Error('分享站点不可达或内容不匹配')
    return {url}
  }
  return {server,origin,urlFor}
}
