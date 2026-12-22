import {beforeEach,afterEach,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {auditPublicFile} from './author-archive.mjs'
import {validate} from '../contracts/validate.ts'
import {calibration,probeEnvironment,rendererKind} from './environment.mjs'

const {launch,close,preview,stop}=vi.hoisted(()=>({
  launch:vi.fn(),close:vi.fn(),preview:vi.fn(),stop:vi.fn()
}))
vi.mock('playwright',()=>({chromium:{launch}}))


const options={root:resolve('.'),loadServer:()=>({preview,browserReady:async()=>{}}),verify:()=>({digest:'abc',bytes:1234})}
const probe=(overrides={})=>probeEnvironment({...options,...overrides})

beforeEach(()=>{
  vi.resetAllMocks()
  vi.stubEnv('WORKSHOP_BROWSER_PATH','nonexistent/mock-only')
  preview.mockReturnValue({address:()=>({port:50000}),close:stop})
})
afterEach(()=>vi.unstubAllEnvs())

function host(overrides={}){
  const results={
    fonts:{chinese:true,latin:true},gl:{name:'ANGLE (Google, SwiftShader Device)',version:'WebGL 2.0'},
    draw:{inside:[0,255,0,255],outside:[0,0,255,255],error:0,lost:false},
    scene:{id:'display',point:[320,310],tick:2,rendered:3,bodies:1},
    shot:{width:640,height:640,target:[254,45,25,255],background:[240,255,248,255]},
    ...overrides
  }
  const queue=[results.fonts,results.gl,results.draw,results.scene,results.shot]
  const page={setDefaultTimeout:vi.fn(),evaluate:async()=>queue.shift(),route:vi.fn(),goto:vi.fn(),
    waitForFunction:vi.fn(),screenshot:async()=>Buffer.from('simulated browser bytes')}
  launch.mockResolvedValue({version:()=> 'test',newPage:async()=>page,close:close.mockResolvedValue()})
  return page
}

it('keeps calibration outside projects and accepts the public schema and archive boundary',()=>{
  auditPublicFile('tools/environment.mjs',readFileSync('tools/environment.mjs'))
  const level=calibration()
  validate('Level',level)
  expect(level.objects).toHaveLength(1)
  expect(level.objects[0].physics.type).toBe('fixed')
  expect(level.objects[0].behaviors).toBeUndefined()
  expect(level.objects[0].position).not.toEqual(level.winCondition.position)
})
it('does not launch a browser or claim graphics with --static',async()=>{
  const report=await probe({staticOnly:true})
  expect(report).toMatchObject({status:'static-only',staticReady:true,kitHash:'abc',graphicsReady:false,graphics:'pending'})
  expect(report.stages.browser).toEqual({status:'skipped',reason:'static-only'})
  expect(launch).not.toHaveBeenCalled()
})
it.each(['E_INTEGRITY','E_DEPENDENCY','E_NODE'])('blocks on %s before launching',async code=>{
  const report=await probe({verify:()=>{throw Error(code+' private/path')}})
  expect(report).toMatchObject({status:'blocked',staticReady:false,stages:{dependencies:{status:'failed',code}}})
  expect(JSON.stringify(report)).not.toContain('private/path')
  expect(launch).not.toHaveBeenCalled()
})
it.each([
  ['spawn EPERM','E_PERMISSION'],['权限不足','E_PERMISSION'],['Executable doesn\'t exist','E_BROWSER_MISSING'],
  ['could not start','E_BROWSER']
])('retains static capabilities after %s',async(message,code)=>{
  launch.mockRejectedValue(Error(message))
  expect(await probe()).toMatchObject({status:'static-only',staticReady:true,graphics:'pending',
    stages:{browser:{status:'failed',code},webgl2:{status:'skipped',reason:'browser'}}})
})
it.each([
  ['ANGLE (Intel UHD Graphics)', 'hardware'],['Apple M3 Pro','hardware'],['ANGLE (NVIDIA RTX)','hardware'],
  ['ANGLE (Microsoft Basic Render Driver)','software'],['llvmpipe (LLVM)','software'],
  ['WebKit WebGL','unknown'],['ANGLE (AMD, Software Renderer)','software']
])('classifies renderer evidence for %s', (name,kind)=>expect(rendererKind(name)).toBe(kind))

it('does not infer a renderer or attempt a scene when WebGL 2 is unavailable',async()=>{
  host({gl:null})
  expect(await probe()).toMatchObject({renderer:'unknown',graphics:'pending',stages:{
    webgl2:{status:'failed',code:'E_WEBGL2'},readback:{status:'skipped',reason:'webgl2'}}})
  expect(preview).not.toHaveBeenCalled()
  expect(close).toHaveBeenCalledOnce()
})
it('requires both shader color and background readback',async()=>{
  host({draw:{inside:[0,255,0,255],outside:[0,255,0,255],error:0}})
  expect(await probe()).toMatchObject({graphics:'failed',stages:{
    webgl2:{status:'passed'},readback:{status:'failed',code:'E_READBACK'},scene:{status:'skipped',reason:'readback'}}})
  expect(preview).not.toHaveBeenCalled()
})
it('checks the full pipeline even when Chinese fonts are missing',async()=>{
  host({fonts:{chinese:false,latin:true}})
  expect(await probe()).toMatchObject({status:'static-only',graphics:'failed',
    stages:{fonts:{code:'E_FONT'},scene:{status:'passed'},screenshot:{status:'passed'}}})
})
it('does not consider a stationary simulation a successful scene probe',async()=>{
  const page=host({scene:{id:'display',point:[320,320],tick:0,rendered:3,bodies:1}})
  page.screenshot=vi.fn()
  expect(await probe()).toMatchObject({graphics:'failed',stages:{
    scene:{code:'E_SCENE'},screenshot:{status:'skipped',reason:'scene'}}})
  expect(page.screenshot).not.toHaveBeenCalled()
  expect(stop).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})
it('distinguishes permissions from bad screenshots',async()=>{
  const page=host()
  page.screenshot=async()=>{throw Error('Access is denied')}
  expect(await probe()).toMatchObject({graphics:'pending',stages:{screenshot:{code:'E_PERMISSION'}}})
})
it('rejects a blank compositor image even when the scene is running',async()=>{
  host({shot:{width:640,height:640,target:[255,255,255,255],background:[255,255,255,255]}})
  expect(await probe()).toMatchObject({graphics:'failed',stages:{scene:{status:'passed'},screenshot:{code:'E_SCREENSHOT'}}})
})
it('records software rendering separately from a passed environment probe',async()=>{
  host()
  expect(await probe()).toMatchObject({status:'ready',renderer:'software',graphicsReady:true,graphics:'passed',
    stages:{browser:{version:'test'},screenshot:{sha256:expect.stringMatching(/^[a-f0-9]{64}$/)}}})
  expect(stop).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})

it('keeps the first fault and discards vendor error paths',async()=>{
  const error=Object.assign(Error('Access denied: private/path'),{details:'private/path'})
  host({fonts:{chinese:false,latin:true}})
  const report=await probe({loadServer:async()=>{throw error}})
  expect(report).toMatchObject({firstFailure:{stage:'fonts',code:'E_FONT'},
    stages:{scene:{code:'E_PERMISSION'},screenshot:{status:'skipped',reason:'scene'}}})
  expect(JSON.stringify(report)).not.toContain('private/path')
})
it('reports a loopback permission failure without assigning a scene or input failure',async()=>{
  host()
  preview.mockImplementation(()=>{throw Object.assign(Error('listen'),{code:'EACCES'})})
  expect(await probe()).toMatchObject({staticReady:true,graphics:'pending',firstFailure:{stage:'scene',code:'E_PERMISSION'}})
  expect(close).toHaveBeenCalledOnce()
})
it('distinguishes shader compilation failure and player WASM startup failure',async()=>{
  host({draw:{error:'vertex-compile'}})
  expect(await probe()).toMatchObject({stages:{readback:{code:'E_READBACK',details:{error:'vertex-compile'}}}})
  host({scene:{error:'wasm'}})
  expect(await probe()).toMatchObject({stages:{scene:{code:'E_SCENE',details:{error:'wasm'}}}})
})
it('uses the selected executable and reports the browser-reported GPU only with complete evidence',async()=>{
  host({gl:{name:'ANGLE (Intel UHD Graphics)',version:'WebGL 2.0'}})
  expect(await probe()).toMatchObject({status:'ready',graphics:'passed',renderer:'hardware'})
  expect(launch).toHaveBeenCalledWith({executablePath:'nonexistent/mock-only'})
})
