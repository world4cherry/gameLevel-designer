import {lstatSync,readFileSync} from 'node:fs'
import {createRequire as requireFromFile} from 'node:module'
import {isDeepStrictEqual as same} from 'node:util'
import type {Choice,Doc} from './author-capture'
import type {reviewHistory} from './author-diagnosis'
import {measure,subjects,type settings} from './author-quality'
import type {Finding,Section} from './author-review-evidence'
import {layoutFindings} from './author-review-evidence'
import {captureLayout} from './framing-audit'
import {digest} from './intake-assets'
import {authorSizes} from './kit-inspection'
import {checkCapture} from './trace-audit'
import type {visualPicks} from './visual-picks'
import {auditVisualViews,visualBases} from './visual-views-audit'

export type History=ReturnType<typeof reviewHistory>
type Attempt=History['attempts'][number]
const parse=(b:Buffer)=>JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''))
const read=(path:string)=>parse(readFileSync(path))

export function latest(history:History,op:string){
  return history.attempts.slice().reverse().find(a=>a.op===op)
}

// Never silently select an older success after an interrupted or unreadable
// command. This only constrains the review, not the original check or seals.
export function requireAttempt(history:History,attempt:Attempt,kitHash:string){
  const uncertain=[...history.unattributed,...history.unreadable].some(p=>
    p.path.endsWith('/command.json')&&p.path.split('/')[1]>attempt.id)
  if(uncertain||!/^\d{13}-[a-zA-Z0-9]{6}$/.test(attempt.id)||
    attempt.state!=='success'||attempt.kitHash!==kitHash)
    throw Error('E_STALE /'+attempt.op+' 最近记录中断、损坏、失败或工具摘要已变化')
}

// Decode only the format emitted by the pinned browser package. Bound the
// deflate stream before the package decoder reconstructs scanlines and RGBA.
// No browser is launched, including for legacy captures.
function pixels(path:string,width:number,height:number):Buffer{
  function invalid(reason:string):never{throw Error('E_STALE /capture/'+path+' '+reason)}
  if(lstatSync(path).size>width*height*5+65536)invalid('图片过大')
  const bytes=readFileSync(path)
  if(bytes.length<57||bytes.readUInt32BE(16)!==width||bytes.readUInt32BE(20)!==height||
    bytes[26]||bytes[27])invalid('PNG 损坏或尺寸不匹配')
  const {PNG}=requireFromFile(import.meta.url)('playwright-core/lib/utilsBundle')
  let data:Buffer
  try{
    checkCapture(bytes)
    // A second header could otherwise change the decoder's allocation.
    for(let i=33;i+12<=bytes.length;i+=bytes.readUInt32BE(i)+12){
      if(bytes.toString('ascii',i+4,i+8)==='IHDR')invalid('PNG 重复图头')
    }
    data=PNG.sync.read(bytes,{checkCRC:true}).data
  }catch{invalid('PNG 校验或解码失败')}
  if(data.length!==width*height*4)invalid('像素不完整')
  const first=data.readUInt32BE(0)
  let visible=false,different=false
  for(let i=0;i<data.length;i+=4){
    visible||=data[i+3]!==0
    different||=data.readUInt32BE(i)!==first
    if(visible&&different)return data
  }
  invalid('图片为空白或单色')
}

// auditAuthorCover has verified the inspection reports. Older camera formats
// do not hash the pairs at capture time, so never infer provenance from pixels.
export function reviewGraphics(attempt:string,framed:boolean){
  const findings:Finding[]=[]
  const base='selfcheck/'+attempt+'/'
  if(!framed)findings.push({section:'graphics',source:'cover',status:'review',
    code:'legacy-capture-unbound',path:base+'result.json',
    next:'旧取景的采集标记不含四屏图片摘要。已核对格式、尺寸与像素差异，无法仅凭旧标记证明图片来源和角色，须对照原件或重新采集'})
  const viewports=authorSizes.map(viewport=>{
    const [width,height]=viewport.split('x').map(Number)
    const image=base+'layout-'+viewport+'.png',overlay=base+'overlay-'+viewport+'.png'
    if(pixels(image,width,height).equals(pixels(overlay,width,height)))
      throw Error('E_STALE /capture/'+image+' 原图与碰撞叠图像素相同，请重新采集')
    const path=base+'inspection-'+viewport+'.json'
    const {observation,report}=read(path)
    const {issues,stable}=report
    findings.push(...layoutFindings(issues,path+'#/report/issues','cover',viewport))
    if(stable.status!=='observed')findings.push({section:'graphics',source:'cover',status:'review',
      viewport,code:'stability-unknown',stage:'stable',reason:stable.reason,path:path+'#/report/stable',
      next:'核对运动和实际操作帧，不能把初态当作稳定态'})
    return {viewport,path,image,overlay,
      framing:observation.framing??null,tick:observation.tick,stable:stable.status,issues:issues.length}
  })
  return {findings,viewports,imageBinding:framed?'capture-digest':'legacy-no-image-digest'}
}

// A local submission proves, at most, which materials were assembled. Rebuild
// the same quality inputs and use the original view validator for every PNG.
export function reviewViews(attempt:Attempt,s:Choice,doc:Doc,settingsNow:ReturnType<typeof settings>,
  players:Record<string,string>,kitHash:string,cover?:{capture:unknown,observation:unknown},
  verifiedPicks?:ReturnType<typeof visualPicks>):Section{
  const {plan,binding}=settingsNow
  const base='selfcheck/'+attempt.id+'/',path=base+'submission.json'
  const submission=read(path),log=read(base+'result.json')
  const sending=attempt.op==='review-art'
  const picks=sending&&plan.stage==='instance'?verifiedPicks:undefined
  if(!same(submission,JSON.parse(log.stdout))||!same(submission.binding,binding)||
    !same(submission.capture,cover?.capture)||!same(submission.picks,picks)||
    submission.schemaVersion!==1||submission.key!==s.key||submission.hash!==doc.info.hash||
    submission.stage!==plan.stage||submission.kitHash!==kitHash||!same(submission.players,players)||
    submission.status!==(sending?'待工作台复核':'已采集')||
    sending&&(!cover||plan.stage==='graybox'||!plan.instances.length||plan.stage==='instance'&&!picks))
    throw Error('E_STALE /submission 送审材料与当前版本、采集或输入不匹配')
  const quality=measure(doc,plan,players,cover?.observation,picks?.hits)
  const bytes=readFileSync(base+'visual.json')
  const objectIds=subjects(quality,plan)
  if(!same(submission.objects,objectIds)||submission.visual!==quality.status||
    submission.qualityHash!==digest(bytes)||!same(parse(bytes),JSON.parse(JSON.stringify(quality))))
    throw Error('E_STALE /visual.json 三维测量已变化')
  const manifest=base+'visual-views.json',raw=readFileSync(manifest)
  const {views}=auditVisualViews(base,parse(raw),{key:s.key,seed:doc.info.seed,hash:doc.info.hash,
    kitHash,players,objectIds,bases:visualBases(quality.objects,doc.level),scene:doc.level.scene,
    ...captureLayout(doc)})
  if(submission.viewHash!==digest(raw)||submission.views!==views.length)
    throw Error('E_STALE /visual-views.json 视图或条目数已变化')
  return {status:'current',evidence:'views',path,manifest,objects:objectIds,
    views:views.length,material:submission.status,next:'逐图核对场景与对象原图和叠图，送审后仍待独立审核'}
}
