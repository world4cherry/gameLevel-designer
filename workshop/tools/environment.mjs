import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

// An environment observation belongs to this host and kit, never to a level.
const detailsKey=Symbol('diagnostic measurements')
const failures={
  dependencies:['E_DEPENDENCY','恢复完整离线包 / Restore the verified offline kit'],
  browser:['E_BROWSER','检查 Edge 或 WORKSHOP_BROWSER_PATH / Check Edge or WORKSHOP_BROWSER_PATH'],
  fonts:['E_FONT','安装本地中文及拉丁字体 / Install Chinese and Latin fonts'],
  webgl2:['E_WEBGL2','检查 WebGL 2 与驱动 / Check WebGL 2 and the graphics driver'],
  readback:['E_READBACK','检查着色器和像素读回 / Check shader execution and pixel readback'],
  scene:['E_SCENE','检查本机监听、WASM 和播放器 / Check loopback, WASM and player startup'],
  screenshot:['E_SCREENSHOT','检查截图、文件写入与画面 / Check screen capture, output and rendered image']
}

export function rendererKind(name){
  if(/swiftshader|llvmpipe|softpipe|lavapipe|software|basic render driver|\bwarp\b|swrast|osmesa/i.test(name))return 'software'
  if(/nvidia|geforce|radeon|\bamd\b|\bintel\b|apple (?:gpu|m\d)|adreno|mali|powervr/i.test(name))return 'hardware'
  return 'unknown'
}

function failure(stage,error){
  let [code,hint]=failures[stage]
  const reason=String(error?.message??error)
  if(/EACCES|EPERM|ERR_ACCESS_DENIED|permission denied|access (?:is )?denied|operation not permitted|read-only file system|EROFS|拒绝访问|访问被拒绝|权限不足|没有权限/i.test(error?.code+' '+reason)){
    code='E_PERMISSION'
    hint='核对当前进程的访问权限 / Check process permissions'
  }else if(error?.code==='ENOSPC'||reason.startsWith('E_DISK')){
    code='E_DISK'
    hint='检查可用空间 / Check free disk space'
  }else if(stage==='dependencies'){
    code=reason.match(/^E_(?:NODE|DEPENDENCY|INTEGRITY|PATH|VERSION)\b/)?.[0]??code
    if(code==='E_NODE')hint='需要 Node.js 24 或更新版本 / Requires Node.js 24 or newer'
  }else if(stage==='browser'&&/ENOENT|executable doesn't exist|not found|找不到/i.test(reason)){
    code='E_BROWSER_MISSING'
  }
  // Playwright errors can contain local profile paths and the full command line.
  return {status:'failed',code,hint,...(error?.[detailsKey]?{details:error[detailsKey]}:{})}
}

function requireProbe(ok,details){
  if(!ok)throw Object.assign(Error('Probe failed'),{[detailsKey]:details})
}

async function checkFonts(){
  await document.fonts.ready
  const c=document.createElement('canvas').getContext('2d')
  c.font='32px sans-serif'
  function glyph(text){
    c.clearRect(0,0,64,64)
    c.fillText(text,4,40)
    return c.canvas.toDataURL()
  }
  const empty=glyph(' '),missing=glyph('\u{10ffff}')
  function distinct(sample){
    const bitmaps=Array.from(sample,glyph)
    return new Set([empty,...bitmaps]).size===bitmaps.length+1&&!bitmaps.includes(missing)
  }
  return {chinese:distinct('游戏工坊'),latin:distinct('Ag2')}
}

function checkWebGL(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=16
  document.body.append(canvas)
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if(!gl||gl.isContextLost())return null
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  return {version:gl.getParameter(gl.VERSION),name:gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER)}
}

// A background clear alone can succeed even when the shader pipeline is broken.
function drawTriangle(){
  const gl=document.querySelector('canvas').getContext('webgl2')
  const program=gl.createProgram()
  function shader(kind,source){
    const part=gl.createShader(kind)
    gl.shaderSource(part,'#version 300 es\n'+source)
    gl.compileShader(part)
    if(!gl.getShaderParameter(part,gl.COMPILE_STATUS))return false
    gl.attachShader(program,part)
    return true
  }
  if(!shader(gl.VERTEX_SHADER,`void main() {
    vec2 p[3] = vec2[3](vec2(-1.,-1.),vec2(1.,-1.),vec2(-1.,1.));
    gl_Position = vec4(p[gl_VertexID],0.,1.);
  }`))return {error:'vertex-compile'}
  if(!shader(gl.FRAGMENT_SHADER,'precision highp float; out vec4 color; void main(){color=vec4(0.,1.,0.,1.);}'))return {error:'fragment-compile'}
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return {error:'link'}
  gl.useProgram(program)
  gl.clearColor(0,0,1,1)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.drawArrays(gl.TRIANGLES,0,3)
  function pixel(n){
    const data=new Uint8Array(4)
    gl.readPixels(n,n,1,1,gl.RGBA,gl.UNSIGNED_BYTE,data)
    return [...data]
  }
  return {inside:pixel(3),outside:pixel(12),error:gl.getError(),lost:gl.isContextLost()}
}

// Construct a stationary calibration target in memory. No authored content,
// player inputs, completion path, or writes into the project tree.
export function calibration(){
  const block={id:'sample',prefab:'box@1',size:[1,1,1],color:'#fa3018',position:[0,.5,0],physics:{type:'fixed'}}
  const [x,y,z]=block.position
  const winCondition={type:'at',target:block.id,position:[x,y+block.size[1],z],tolerance:0}
  return {id:'display',revision:1,seed:0,schemaVersion:1,
    scene:{template:'studio@1',gravity:[0,-9.81,0],title:'显示检测',task:'Display test'},
    objects:[block],zones:[],winCondition,onWin:[{type:'showSuccess'}]}
}

async function sceneProbe(page,root,{preview,browserReady}){
  const runtime=join(root,'runtime')
  const level=calibration()
  const nav={schemaVersion:1,defaultKey:level.id+'@1',entries:[{id:level.id,revision:1,label:'检测'}]}
  const server=preview(join(runtime,'dist-test'),0,undefined,undefined,nav,runtime)
  try{
    await browserReady(server)
    const base='http://127.0.0.1:'+server.address().port
    await page.route(base+'/levels/'+level.id+'/1/level.json',r=>r.fulfill({json:level}))
    await page.goto(base+'/?nav=1')
    await page.waitForFunction(()=>document.querySelector('dialog[open]')||
      (document.querySelector('canvas[data-ready]')&&window.observe?.(-2).tick>0))
    const sample=await page.evaluate(()=>{
      if(document.querySelector('dialog[open]')){
        const message=document.querySelector('dialog p')?.textContent??''
        return {error:/WASM/.test(message)?'wasm':/WebGL|图形/.test(message)?'context':'player'}
      }
      const {tick,rendered,resources,screen,raw}=window.observe(-2)
      return {id:raw.id,tick,rendered,bodies:resources.bodies,point:screen.sample}
    })
    requireProbe(sample?.id===level.id&&sample.tick>0&&sample.rendered>=3&&sample.bodies===1&&
      sample.point?.length===2&&sample.point.every(Number.isFinite),sample)
    return sample
  }finally{server.close()}
}

async function screenshotProbe(page,point,outputDir){
  const png=await page.screenshot({type:'png'})
  const file='environment.png'
  const evidence={bytes:png.length,sha256:createHash('sha256').update(png).digest('hex')}
  if(outputDir){
    writeFileSync(join(outputDir,file),png,{flag:'wx'})
    evidence.file=file
  }
  // Decode the actual compositor output. A nonempty PNG can still be blank.
  const sample=await page.evaluate(async({bytes,point:[x,y]})=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'image/png'}))
    const {width,height}=bitmap
    const canvas=document.createElement('canvas')
    canvas.width=width
    canvas.height=height
    const c=canvas.getContext('2d')
    c.drawImage(bitmap,0,0)
    bitmap.close()
    const pixel=(x,y)=>[...c.getImageData(Math.round(x),Math.round(y),1,1).data]
    return {width,height,target:pixel(x,y),background:pixel(24,y)}
  },{bytes:png.toString('base64'),point})
  const red=([r,g,b,a])=>a===255&&r>g+50&&r>b+50
  const result={...evidence,...sample}
  requireProbe(sample.width===640&&sample.height===640&&red(sample.target)&&!red(sample.background),result)
  return result
}

const loadRuntime=root=>import(pathToFileURL(join(root,'runtime','tools','serve.mjs')).href)

export async function probeEnvironment({root,verify,staticOnly=false,outputDir,loadServer=loadRuntime}){
  const stages=Object.fromEntries(Object.keys(failures).map(k=>[k,{status:'skipped',reason:'dependencies'}]))
  const report={schemaVersion:1,host:{node:process.version,platform:process.platform,arch:process.arch},
    status:'blocked',staticReady:false,graphicsReady:false,graphics:'pending',renderer:'unknown',stages}
  async function run(name,check){
    try{
      stages[name]={status:'passed',...await check()}
      return true
    }catch(error){
      stages[name]=failure(name,error)
      report.firstFailure??={stage:name,code:stages[name].code}
      for(const stage of Object.values(stages))if(stage.status==='skipped')stage.reason=name
      return false
    }
  }
  let chromium,browser,page
  if(!await run('dependencies',async()=>{
    // Do not execute vendor code until the host has checked all package bytes.
    const kit=await verify()
    report.kitHash=kit.digest
    if(kit.version)report.version=kit.version
    chromium=(await import('playwright')).chromium
    requireProbe(typeof chromium?.launch==='function')
    return {bytes:kit.bytes}
  }))return report
  report.staticReady=true
  report.status='static-only'
  if(staticOnly){
    for(const stage of Object.values(stages))if(stage.status==='skipped')stage.reason='static-only'
    return report
  }
  try{
    if(!await run('browser',async()=>{
      const executablePath=process.env.WORKSHOP_BROWSER_PATH
      browser=await chromium.launch(executablePath?{executablePath}:{channel:'msedge'})
      page=await browser.newPage({viewport:{width:640,height:640},deviceScaleFactor:1,serviceWorkers:'block'})
      page.setDefaultTimeout(15000)
      return {version:browser.version(),source:executablePath?'WORKSHOP_BROWSER_PATH':'msedge'}
    }))return report

    // Fonts and graphics are independent. Keep collecting evidence on a host
    // without Chinese glyphs, even though it isn't ready for author captures.
    await run('fonts',async()=>{
      const fonts=await page.evaluate(checkFonts)
      requireProbe(fonts.chinese&&fonts.latin,fonts)
      return fonts
    })
    if(await run('webgl2',async()=>{
      const gl=await page.evaluate(checkWebGL)
      requireProbe(gl)
      report.renderer=rendererKind(gl.name)
      return gl
    })&&await run('readback',async()=>{
      const result=await page.evaluate(drawTriangle)
      requireProbe(!result.lost&&result.error===0&&result.inside.join()==='0,255,0,255'&&
        result.outside.join()==='0,0,255,255',result)
      return result
    })&&await run('scene',async()=>sceneProbe(page,root,await loadServer(root)))){
      await run('screenshot',()=>screenshotProbe(page,stages.scene.point,outputDir))
    }
    report.graphicsReady=Object.values(stages).every(s=>s.status==='passed')
    if(report.graphicsReady){
      report.status='ready'
      report.graphics='passed'
    }else if(['fonts','readback','scene','screenshot'].some(name=>{
      const s=stages[name]
      return s.status==='failed'&&!['E_PERMISSION','E_DISK'].includes(s.code)
    }))report.graphics='failed'
    return report
  }finally{await browser?.close().catch(()=>{})}
}
