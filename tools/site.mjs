// Copied verbatim to exported games as start.mjs. Node standard library only.
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomInt} from 'node:crypto'
import {lstatSync, readFileSync, realpathSync} from 'node:fs'
import {extname, join} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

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
  // Use a high dynamic port. Browsers silently block certain low ports.
  for (let attempt = 0; ; attempt++) {
    try {
      server.listen(port || randomInt(49152, 65536), '127.0.0.1')
      await once(server,'listening')
      break
    } catch (error) {
      if (port || error.code !== 'EADDRINUSE' || attempt >= 12) throw error
    }
  }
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
