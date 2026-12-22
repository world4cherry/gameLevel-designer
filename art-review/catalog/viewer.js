import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'

const $=s=>document.querySelector(s)
const [{assets},{labels}]=await Promise.all(['assets','approved'].map(n=>fetch('/'+n+'.json').then(r=>r.json())))
const pageSize=18
const picks=('sofa toy-rocket toothbrush-holder burger baguette-basket home-office teddy-bear convertible ambulance 1950s-sedan corner-shop bevel-gear factory-stamping-press alchemist-workbench cute-bee mushroom-fairy-house japanese-bridge locomotive').split(' ')
const slug=a=>a.id.split('/')[1].split('@')[0]
const curated=picks.map(k=>assets.find(a=>slug(a)===k))
const dialog=$('dialog'),canvas=$('canvas'),loader=new GLTFLoader()
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
renderer.setClearColor(0xf1f0e9)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.01,60)
const key=new T.DirectionalLight(0xfff5e7,2.1)
key.position.set(4,8,5)
scene.add(key,new T.HemisphereLight(0xfffaf0,0xc3cddd,1.95))
const controls=new OrbitControls(camera,canvas)
controls.enablePan=false
controls.minDistance=1.6
controls.maxDistance=9
const render=()=>renderer.render(scene,camera)
controls.addEventListener('change',render)
let selected,sequence=0,page=0,featured=true
function dispose(model){
 const resources=new Set()
 model.traverse(o=>{
  if(!o.isMesh)return
  resources.add(o.geometry)
  for(const mat of [o.material].flat()){
   resources.add(mat)
   for(const tx of Object.values(mat))if(tx?.isTexture)resources.add(tx)
  }
 })
 for(const r of resources){r.dispose();if(r.isTexture)r.image?.close?.()}
 scene.remove(model)
}
async function draw(row,token,full){
 const model=(await loader.loadAsync('/objects/'+row.sha256+'.glb')).scene
 try{
  if(sequence!==token)return
  const box=new T.Box3().setFromObject(model,true),size=box.getSize(new T.Vector3())
  const center=box.getCenter(new T.Vector3())
  const differs=(vec,expected)=>vec.toArray().some((x,i)=>!Number.isFinite(x)||Math.abs(x-expected[i])>1e-5)
  if(differs(size,row.size)||differs(center,row.center))throw Error('包围盒不符 '+row.id)
  const radius=box.getBoundingSphere(new T.Sphere()).radius
  model.position.sub(center).divideScalar(radius)
  model.scale.divideScalar(radius)
  scene.add(model)
  const width=full?1024:320
  renderer.setSize(width,width,false)
  camera.position.set(2,1.55,3.2).setLength(3.8)
  controls.update()
  render()
  if(full)selected=model
  else return canvas.toDataURL()
 }finally{if(selected!==model)dispose(model)}
}
async function open(row){
 const token=++sequence
 $('dialog b').textContent=row.id
 $('dialog p').textContent=row.size.map(n=>+n.toFixed(4)).join(' × ')+' m　/　'+row.triangles+' 面　/　'+(row.bytes/1024).toFixed(1)+' KiB'
 $('dialog a').href=row.source
 renderer.clear()
 dialog.showModal()
 try{await draw(row,token,true)}catch(e){if(token===sequence)$('dialog p').textContent=e.message;console.error(e)}
}
dialog.onclose=()=>{if(selected)dispose(selected);selected=null;list()}
$('#back').onclick=()=>dialog.close()
const cached=new Map()
async function list(){
 const token=++sequence,q=$('input').value.trim().toLowerCase(),pack=$('select').value
 const terms=q.split(/\s+/)
 const rows=featured?curated:assets.filter(a=>(!pack||a.pack===pack)&&terms.every(word=>[a.id,...a.tags,...a.roles].some(t=>t.includes(word))))
 const start=page*pageSize,end=Math.min(rows.length,start+pageSize)
 $('#prev').disabled=!page
 $('#next').disabled=end>=rows.length
 $('#first').textContent=featured?'查看全部':'精选'
 $('#count').textContent=(rows.length?start+1:0)+'–'+end+' / '+rows.length
 $('main').replaceChildren()
 if(!rows.length)$('main').textContent='未找到模型，请更换关键词或选择全部套装。'
 for(const row of rows.slice(start,end)){
  if(sequence!==token)return
  const card=document.createElement('button')
  card.className='card'
  const img=new Image(),name=document.createElement('b'),pack=document.createElement('small')
  name.textContent=slug(row)
  card.title=row.id
  img.alt=''
  pack.textContent=labels[row.pack]+' · '+Math.round(row.bytes/1024)+' KiB'
  card.append(img,name,pack)
  card.onclick=()=>open(row)
  $('main').append(card)
  try{
   if(!cached.has(row.id)){
    const src=await draw(row,token,false)
    if(!src)return
    cached.set(row.id,src)
    if(cached.size>72)cached.delete(cached.keys().next().value)
   }
   img.src=cached.get(row.id)
  }catch(e){img.alt='加载失败';console.error(row.id,e)}
 }
}
for(const [k,v] of Object.entries(labels))$('select').add(new Option(v,k))
$('select').onchange=$('input').oninput=()=>{page=0;featured=false;list()}
$('#prev').onclick=()=>{page--;list()}
$('#next').onclick=()=>{page++;list()}
$('#first').onclick=()=>{$('select').value=$('input').value='';page=0;featured=!featured;list()}
list()
