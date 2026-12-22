// Copied verbatim to exported games as start.mjs. Node standard library only.
import {createServer} from 'node:http'
import {once} from 'node:events'
import {lstatSync, readFileSync, realpathSync} from 'node:fs'
import {extname, join} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

// Keep this standalone copy in sync with tools/serve.mjs. Both are tested together.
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

const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript',
  '.json':'application/json', '.glb':'model/gltf-binary',
  '.txt':'text/plain; charset=utf-8', '.md':'text/plain; charset=utf-8'
}
export async function serve(read, port = 0) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('E_PORT 0–65535')
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    if (!['GET','HEAD'].includes(request.method)) return response.writeHead(405).end()
    const path = request.url.split('?')[0]
    const name = path === '/' ? 'index.html' : path.slice(1)
    try {
      const data = path.startsWith('/') && read(name)
      if (!data) return response.writeHead(404).end()
      response.writeHead(200, {'Content-Type': types[extname(name)] || types['.html'], 'Content-Length': data.length})
      response.end(data)
    } catch {
      response.writeHead(503).end()
    }
  })
  server.listen(port,'127.0.0.1')
  await browserReady(server,port)
  return {url:'http://127.0.0.1:' + server.address().port + '/', close:() => server.close()}
}

// Only public player files are served, even if other files have been added.
const allowed = /^(?:index\.html|navigation\.json|assets\/[\w-]+\.(?:js|css)|licenses\/[\w.-]+\.(?:md|txt)|models\/[a-f0-9]{64}\.glb|levels\/[\w][\w.-]{0,95}\/[1-9]\d{0,9}\/(?:level|art)\.json)$/
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = fileURLToPath(new URL('./site/', import.meta.url))
  const read = name => {
    if (!allowed.test(name)) return
    const p = join(root, name)
    const entry = lstatSync(p,{throwIfNoEntry:false})
    if (entry?.isFile() && entry.nlink === 1 && realpathSync(p) === p) return readFileSync(p)
  }
  if (!read('index.html') || !read('navigation.json')) throw Error('E_SITE 缺少 site 文件')
  const {url} = await serve(read, Number(process.argv[2] ?? 0))
  console.log(url)
}
