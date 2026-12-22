import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync} from 'node:fs'
import {basename, dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {serve} from './site.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
// Derived JSON writes -0 as 0. Normalize decoded values only, matching
// production's layout comparison. The original buffers remain hash-bound.
const parse = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''),
  (_,value)=>Object.is(value,-0)?0:value)
const exists = path => lstatSync(path, {throwIfNoEntry:false})
function regular(path) {
  const file = exists(path)
  if (!file?.isFile() || file.nlink !== 1 || realpathSync(path) !== path) throw Error('E_FILE ' + path)
  return readFileSync(path)
}
function folder(path) {
  if (!exists(path)?.isDirectory() || realpathSync(path) !== path) throw Error('E_PATH ' + path)
  return path
}
function project(root, id, revision) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(id) || !Number.isSafeInteger(revision) ||
      revision < 1 || revision > 2147483647) throw Error('E_KEY 关卡编号或版本无效')
  const key = id+'@'+revision
  const data = resolve(root,'projects',id,'data')
  const prefix = 'levels/'+id+'/'+revision+'/'
  const levelDir = resolve(data, prefix)
  const nav = {schemaVersion:1, defaultKey:key, entries:[{id,revision,label:id}]}
  return {key,id,revision,prefix,data,levelDir,nav}
}
function readGroup(dir, pattern, files) {
  const contents = new Map()
  for (const name of readdirSync(folder(dir))) {
    if (!pattern.test(name)) throw Error('E_FILE ' + join(dir,name))
    const bytes = regular(join(dir,name))
    contents.set(name,bytes)
    files.set(basename(dir)+'/'+name,bytes)
  }
  return contents
}
function player(root) {
  const dist = resolve(root,'runtime','dist')
  const files = new Map([['index.html',regular(join(dist,'index.html'))]])
  readGroup(join(dist,'assets'),/^[\w-]+\.(?:css|js)$/,files)
  return files
}

// Include only runtime resources referenced by this one revision.
function sceneFiles(p, proposal) {
  const records = new Map()
  const take = name => {
    const bytes = regular(join(p.levelDir, name))
    records.set(name,bytes)
    return bytes
  }
  if (proposal) {
    if (proposal.key !== p.key || !proposal.files?.length) throw Error('E_STALE 请重新执行 check')
    const names = readdirSync(folder(p.levelDir)).sort()
    if (names.length !== proposal.files.length) throw Error('E_STALE 关卡文件数量已变更')
    for (const [i,name] of names.entries()) {
      const data = take(name)
      const row = proposal.files[i]
      if (row.name !== name || data.length !== row.bytes || digest(data) !== row.sha256)
        throw Error('E_STALE 请重新执行 check ' + name)
    }
  }
  const scene = new Map([['navigation.json',Buffer.from(JSON.stringify(p.nav))]])
  const load = name => {
    const data = records.get(name) ?? take(name)
    scene.set(p.prefix+name,data)
    return parse(data)
  }
  const level = load('level.json')
  if (level.id !== p.id || level.revision !== p.revision) throw Error('E_KEY 请核对 level.json 中的 id 和 revision')
  if (level.scene.art) {
    if (!exists(join(p.levelDir,'art.json'))) throw Error('E_MISSING 缺少 art.json，请运行 compose '+p.key)
    const art = load('art.json')
    const {assets:_, ...layout}=art
    if (!isDeepStrictEqual(parse(records.get('layout.json') ?? take('layout.json')),layout))
      throw Error('E_STALE 模型布局已更改，请运行 compose '+p.key)
    for (const asset of art.assets) {
      if (!/^[0-9a-f]{64}$/.test(asset.sha256) || asset.license !== 'CC0-1.0') throw Error('E_ASSET ' + asset.id)
      const path = 'models/'+asset.sha256+'.glb'
      const data = scene.get(path) ?? regular(join(p.data,path))
      if (data.length !== asset.bytes || digest(data) !== asset.sha256) throw Error('E_HASH '+path)
      scene.set(path,data)
    }
  }
  return scene
}

const jsonText = value => JSON.stringify(value).replaceAll('<','\\u003c')
function offline(files, licenses, scene, key) {
  const embedded = {}
  for (const [name,bytes] of scene)
    embedded['/'+name] = name.endsWith('.glb') ? bytes.toString('base64') : parse(bytes)
  const source = files.get('index.html').toString()
  const notices = Object.fromEntries(Array.from(licenses, ([name,bytes]) => [name,bytes.toString()]))
  const data = '<script type="application/json" id="licenses">'+jsonText(notices)+'</script>'+
    '<script type="application/json" id="local-levels" data-first="'+key+'">'+jsonText(embedded)+'</script>'
  let scripts = 0, styles = 0
  const html = source
    .replace(/<link [^>]*href="\/(assets\/[\w-]+\.css)"[^>]*>/g, (_,name) => {
      styles++
      return '<style>'+files.get(name).toString().replace(/<\/style/gi,'<\\/style')+'</style>'
    })
    .replace(/<script [^>]*src="\/(assets\/[\w-]+\.js)"[^>]*><\/script>/g, (_,name) => {
      scripts++
      return data+'<script type="module">'+files.get(name).toString().replace(/<\/script/gi,'<\\/script')+'</script>'
    })
  if (scripts !== 1 || styles !== 1) throw Error('E_PLAYER 请使用工具包提供的单脚本播放器')
  return Buffer.from(html)
}

export function exportGame({root,id,revision,proposal}) {
  if (!proposal) throw Error('E_STALE 请先完成 check')
  const p = project(root,id,revision)
  const files = player(root)
  const rows = [...files.keys()].sort().map(name => {
    const data = files.get(name)
    return digest(data)+'\t'+data.length+'\t'+name+'\n'
  })
  if (digest(rows.join('')) !== proposal.players?.release) throw Error('E_PLAYER 播放器和本次自检不一致')
  const licenses = readGroup(resolve(root,'licenses'),/^[\w.-]+\.(md|txt)$/,files)
  if (!licenses.has('ASSETS.md') || !licenses.has('LIBRARIES.md')) throw Error('E_FILE 缺少许可说明')
  const scene = sceneFiles(p,proposal)
  const html = offline(files,licenses,scene,p.key)
  const parent = resolve(root,'output',id)
  const directory = join(parent,String(revision))
  if (exists(directory)) throw Error('E_EXISTS 保留现有导出，请创建新修订或先移走 '+directory)
  for (const dir of [dirname(parent),parent]) {
    if (!exists(dir)) mkdirSync(dir)
    folder(dir)
  }
  // Never publish a partially written directory.
  const pending = mkdtempSync(join(parent,'.building-'))
  const manifest = []
  const save = (path, data) => {
    const dest = join(pending,path)
    mkdirSync(dirname(dest),{recursive:true})
    writeFileSync(dest,data,{flag:'wx'})
    manifest.push({path,bytes:data.length,sha256:digest(data)})
  }
  for (const [name,data] of [...files,...scene]) save('site/'+name,data)
  save('game.html',html)
  save('start.mjs',regular(fileURLToPath(new URL('./site.mjs',import.meta.url))))
  const report = Buffer.from(JSON.stringify({key:p.key,files:manifest},null,2)+'\n')
  save('manifest.json',report)
  renameSync(pending,directory)
  return {key:p.key,directory,html:join(directory,'game.html'),site:join(directory,'site'),
    start:join(directory,'start.mjs'),hash:digest(report),files:manifest.length}
}

export async function preview({root,id,revision,port=0}) {
  const p = project(root,id,revision)
  const files = player(root)
  files.set('preview',Buffer.from(panel(p.key)))
  let scene = sceneFiles(p)
  const server = await serve(name => {
    if (name === 'navigation.json') scene = sceneFiles(p)
    return files.get(name) ?? scene.get(name)
  },port)
  return {url:server.url+'preview',gameUrl:server.url,key:p.key,close:server.close}
}

function panel(key) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">
<title>游戏预览 · $KEY</title>
<style>
*{box-sizing:border-box}
body{height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr) auto;margin:0;font:14px system-ui,"Microsoft YaHei",sans-serif;color:#f3f7fa;background:#101722}
header,footer,section{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header,footer{padding:12px 20px;background:#151f2f;justify-content:space-between}
header{border-bottom:1px solid #334052}
footer{border-top:1px solid #334052;color:#bdc8d6;font-size:12px}
b{font-weight:650;letter-spacing:.04em}
code{max-width:min(220px,50vw);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#97aaC3}
button,a,select{background:#23344c;color:#f3f7fa;border:1px solid #3b506b;font:inherit;border-radius:7px;cursor:pointer;padding:7px 11px;line-height:20px;text-decoration:none}
button:hover,select:hover{background:#314864}
a{background:#72e5c4;border-color:#72e5c4;color:#112625;font-weight:bold}
a:hover{background:#acf7df}
:focus-visible{outline:3px solid #f9cd8b;outline-offset:2px}
main{position:relative;background:radial-gradient(#293749 .8px,transparent 1px) center/15px 15px;overflow:hidden}
iframe{position:absolute;left:50%;top:50%;transform-origin:center;border:0;box-shadow:0 0 0 1px #5e758d,0 10px 40px #070d17}
#status:before{content:'';display:inline-block;border-radius:50%;background:#72e5c4;width:7px;height:7px;margin-right:7px}
@media(max-width:700px){header,footer{padding:8px 10px}button,a,select{font-size:12px;padding:4px 7px}section{gap:5px}footer{gap:4px}}
</style></head>
<body>
<header>
<section><b>关卡预览</b><code title="$KEY">$KEY</code></section>
<section>
<select aria-label="选择游戏视口">
<option value="">适应窗口</option>
<option>390 × 844</option><option>360 × 800</option><option>430 × 932</option><option>1280 × 720</option>
</select>
<button id="reset">重置</button><button id="reload">重新载入</button>
<a href="/" target="_blank" rel="noopener">独立试玩 ↗</a>
</section></header>
<main><iframe title="游戏画面"></iframe></main>
<footer><span id="status" role="status">保存关卡后重新载入</span><span id="scale"></span></footer>
<script>
const stage=document.querySelector('main'),frame=document.querySelector('iframe'),mode=document.querySelector('select')
const fit=()=>{
  const width=stage.clientWidth,height=stage.clientHeight
  if(!width||!height)return
  const [w,h]=mode.value?mode.value.split(' × ').map(Number):[width,height]
  const factor=Math.min(1,width/w,height/h)
  frame.width=w
  frame.height=h
  frame.style.transform='translate(-50%,-50%) scale('+factor+')'
  document.querySelector('#scale').textContent=w+' × '+h+'　·　'+Math.round(factor*100)+'%'
}
new ResizeObserver(fit).observe(stage)
fit()
function restart(){
  fit()
  frame.src='/'
}
document.querySelector('#reload').onclick=restart
document.querySelector('#reset').onclick=()=>{
  const button=frame.contentDocument?.querySelector('#reset')
  if(button)button.click()
  else restart()
}
mode.onchange=restart
restart()
</script></body></html>`.replaceAll('$KEY',key)
}
