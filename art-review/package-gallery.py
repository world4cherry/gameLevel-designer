from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json,hashlib
art=Path(__file__).resolve().parent
root=art.parent
catalog=art/'catalog'
work=root/'workshop'
prod=root/'production'
assets=json.loads((catalog/'assets.json').read_text('utf8'))['assets']
proofs=sorted({(catalog/a['proof']).resolve() for a in assets}|{art/'quaternius'/'License.txt'})
def proof(z):
 for p in proofs:z.write(p,p.relative_to(art))
def files(z,folder,base):
 for p in sorted(folder.rglob('*')):
  if p.is_file():z.write(p,p.relative_to(base))
with ZipFile(art/'AI-Assets-v1.zip','x',ZIP_DEFLATED) as z:
 proof(z)
 for p in sorted(catalog.iterdir()):
  if p.is_file() and p.suffix in ['.json','.md','.mjs']:z.write(p,p.relative_to(art))
 files(z,catalog/'objects',art)
with ZipFile(art/'Art-Trials-v1.zip','x',ZIP_DEFLATED) as z:
 files(z,work/'dist',work);proof(z);used=set()
 for n in range(1,7):
  folder=prod/'levels'/'gallery'/str(n)
  for f in ['level.json','art.json']:z.write(folder/f,(folder/f).relative_to(prod))
  for a in json.loads((folder/'art.json').read_text())['assets']:used.add(a['sha256'])
 for sha in sorted(used):z.write(prod/'models'/(sha+'.glb'),'models/'+sha+'.glb')
 z.writestr('credits.json',json.dumps([a for a in assets if a['sha256'] in used],ensure_ascii=False,indent=2))
 for dep in ['three','ajv','@dimforge/rapier3d-compat']:
  z.write(work/'node_modules'/dep/'LICENSE','licenses/'+dep.split('/')[-1]+'.txt')
 z.writestr('README.txt','解压后安装 Node.js 24，在解压目录运行 node start.mjs，再打开 http://127.0.0.1:4283/ 。不要直接双击 HTML。本机预览无外网依赖。远端部署请用 HTTPS，将 dist 内容放在站点根，同时放入 models 和 levels，入口 /?id=gallery&v=1 。仅为美术审阅候选，不是签收发布包。')
 z.writestr('start.mjs',r'''import http from 'node:http'
import {readFile} from 'node:fs/promises'
http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname
 if(req.url==='/'){res.writeHead(302,{Location:'/?id=gallery&v=1'});return res.end()}
 const file=path==='/'?'dist/index.html':/^\/assets\/[\w-]+\.(js|css)$/.test(path)?'dist'+path:/^\/(models\/[a-f0-9]{64}\.glb|levels\/gallery\/[1-6]\/(level|art)\.json)$/.test(path)?path.slice(1):null
 try{if(!file)throw Error();const b=await readFile(new URL(file,import.meta.url));res.writeHead(200,{'Content-Type':({html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',json:'application/json',glb:'model/gltf-binary'})[file.split('.').pop()]});res.end(b)}catch{res.writeHead(404);res.end()}
}).listen(4283,'127.0.0.1',()=>console.log('http://127.0.0.1:4283/'))
''')
for n,items,prefix in [('AI-Assets-v1.zip',assets,'catalog/objects/'),('Art-Trials-v1.zip',[a for a in assets if a['sha256'] in used],'models/')]:
 with ZipFile(art/n) as z:
  assert z.testzip() is None
  for a in items:assert hashlib.sha256(z.read(prefix+a['sha256']+'.glb')).hexdigest()==a['sha256']
  print(n,len(items),(art/n).stat().st_size,hashlib.sha256((art/n).read_bytes()).hexdigest())
