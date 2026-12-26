// Build a single offline experience from the real player and the three
// frozen public samples. The optional observation build is private to QA.
import {build} from 'esbuild'
import {readFileSync as read, writeFileSync, mkdirSync, readdirSync} from 'node:fs'
import {join, dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {bounds,trial} from './cases.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const ws=resolve(here,'../..')
const hash=data=>createHash('sha256').update(data).digest('hex')
const text=file=>read(file,'utf8')
const observation=process.argv.includes('--observe')
const target=resolve(process.argv[2]||join(ws,'evidence/lens-trial'))
const data={}
for(const id of Object.keys(bounds)){
  const path='/levels/'+id+'/6/'
  const get=name=>JSON.parse(text(join(ws,'../production',path,name)))
  const art=get('art.json')
  data[path+'art.json']=art
  data[path+'level.json']=trial(get('level.json'),'C')
  for(const {sha256,bytes} of art.assets){
    const key='/models/'+sha256+'.glb'
    const source=read(join(ws,'../production',key))
    if(hash(source)!==sha256||source.length!==bytes)throw Error(key)
    data[key]=source.toString('base64')
  }
}
const result=await build({
  absWorkingDir:ws, entryPoints:['player/main.ts'], bundle:true, write:false, format:'iife',
  target:'es2022', minify:true, legalComments:'inline', outfile:'local.js',
  define:{'import.meta.env.MODE':JSON.stringify(observation?'observe':'production'),
    'import.meta.env.CT_INTERNAL':'false','__AUTHOR_KIT__':'false'},
  plugins:[{name:'trial-only-gallery',setup(build){
    build.onLoad({filter:/[\\/](gallery|collection)\.css$/},()=>({contents:'',loader:'css'}))
    build.onResolve({filter:/^\.\/gallery$/},({importer})=>{
      if(importer===join(ws,'player/main.ts'))return {path:join(here,'gallery-hook.ts')}
    })
  }}]
})
const get=ext=>result.outputFiles.find(o=>o.path.endsWith(ext))?.text??''
if(!get('.js').includes('[data-lens]'))throw Error('Missing comparison controls')
const escape=data=>JSON.stringify(data).replaceAll('<','\\u003c')
const license=['three','@dimforge/rapier3d-compat','@noble/hashes','ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string'].map(pkg=>{
  const dir=join(ws,'node_modules',pkg)
  const name=readdirSync(dir).find(f=>/^licen[cs]e(\.|$)/i.test(f))
  if(!name)throw Error('license '+pkg)
  return pkg+'\n'+text(join(dir,name))
}).join('\n')
// The internal collision toggle is fixed to the window by the debug player.
// Keep it clear of the comparison controls in the portrait layout.
const debugStyle=observation?
  '@media(max-width:780px) and (orientation:portrait){#physics-overlay+button{left:4px!important;bottom:calc(var(--bottom) + 1px)!important;width:70px!important;font-size:12px!important;background:#ffffffcf}}':''
const html=text(join(here,'trial.html'))
  .replace('<!--styles-->',()=>'<style>'+get('.css')+'\n'+text(join(here,'trial.css'))+debugStyle+'</style>')
  .replace('<!--scripts-->',()=>'<script type="application/json" id="local-levels" data-first="L01@6">'+escape(data)+'</script>\n<script>'+get('.js').replace(/<\/script/gi,'<\\/script')+'</script>\n<!-- Grab3D Cozy / CC0\n'+license.replaceAll('--','—')+'-->')
mkdirSync(target,{recursive:true})
const name=observation?'observe.html':'小小物境-三关九种视角.html'
writeFileSync(join(target,name),html)
console.log(JSON.stringify({name,sha256:hash(html),bytes:Buffer.byteLength(html),
  assets:Object.keys(data).filter(k=>k.endsWith('.glb')).length,observation}))
