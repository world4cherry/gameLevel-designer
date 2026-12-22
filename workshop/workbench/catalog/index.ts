import {basename,dirname,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import suites from '../../tools/suites.json'
import type {Change,Entry,Group,Report} from '../shared/types'
import {readQA,readRun} from './audit'
import {file,manifest,sha,tree} from './manifest'
import {archive,pin,snapshot,type Revision} from './snapshot'
import {approvedScope,attachReceipt,chronologicalRuns,type ApprovedOptions} from './approved'
import {loadApproval} from '../../tools/approval'
import {attachAuthors} from './author'
import {attachProduction} from './production'
import {verifyReview} from '../../tools/handoff-approval'

interface Config extends ApprovedOptions {
  archiveDir:string
  runs:string[]
  qa:string[]
  levels?:string
  sourceCommit?:string
  playerDir?:string
  observeDir?:string
  drafts?:string[]
}

function detail(data:Revision,entry:Entry) {
  const {objects,zones,winCondition,onWin,...settings}=data.level
  const {models,assets,navigation,...style}=data.art??{}
  const named=(list:any[],name:string)=>Object.fromEntries((list??[]).map((v,i)=>[v[name]??i,v]))
  return {'版本':{内容:entry.contentHash,播放器:entry.playerHash,封面:entry.coverHash},
    '参数':settings,'规则':{winCondition,onWin},'对象':named(objects,'id'),'检测区':named(zones,'id'),
    '导航':entry.submission?{默认:entry.submission.defaultKey,顺序:data.links}:navigation??[],
    '资源':named(assets,'id'),'外观':style,'模型':models??[],
    ...(entry.submission?.delivery?{'交付文件':data.delivery,'交付摘要':data.source}:{})}
}
function diffObjects(a:object,b:object){
  const changes:Change[]=[]
  function format(v:unknown){
    if(v===undefined)return ''
    const s=JSON.stringify(v)
    return s.length<=260?s:s.slice(0,210)+'… (SHA-256 '+sha(s).slice(0,12)+')'
  }
  function compare(path:string,before:any,after:any){
    const same=isDeepStrictEqual(before,after)
    if(before&&after&&typeof before==='object'&&typeof after==='object'&&
      (!same||path===''||path==='对象'||path==='版本')){
      for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
        compare(path?path+' / '+k:k,Object.hasOwn(before,k)?before[k]:undefined,Object.hasOwn(after,k)?after[k]:undefined)
      }
      return
    }
    changes.push({path,before:format(before),after:format(after),
      kind:same?'未变':before===undefined?'新增':after===undefined?'删除':'修改'})
  }
  compare('',a,b)
  return changes
}

// Covers only registered content. Never infer a candidate from a cache directory.
const groups:[Group,string[]][]=[
  ['current',suites.current],['history',suites.history],['lab',suites.lab],
  ['gallery',suites.gallery],['interaction',['interaction@3']]
]
const summaries:Record<number,string>={
  1:'首版三关，采用原始场景与交互。',
  2:'增加旋转视角、物理碰撞与抓放。',
  3:'更新推动、长按拿起和刚体交互。',
  4:'修订旋转视角下的搬运、落点提示与放置。'
}
const changes:Record<string,string>={
  'L01@6':'三本书可按任意顺序横排对齐，推动和拿起使用同一进度，蜡笔从筒口放入。',
  'L02@6':'改为调车解谜。沿箭头移动滑块腾出空位，让三块黄色滑块离开横向铁轨，支持撤销。',
  'L03@6':'加快飞行节奏，剩下最后一只蜜蜂时进一步提速。'
}
function description(entry:Entry){
  if(entry.group==='draft')return '第 5 修订 · 挡栏体验稿，限本机对照。'
  const historical=suites.history.includes(entry.key)?summaries[entry.revision]:undefined
  if(entry.group==='history'||entry.group==='current')return (changes[entry.key]??historical??'无作者说明。')+
    (entry.group==='history'?' 现播放器兼容试玩，原包以历史决定关联的归档为准。':'')
  return '实验或对照样例，独立于正式候选。'
}

function issue(error:unknown){
  const message=String(error)
  const code=message.match(/\bE_[A-Z_]+\b/)?.[0]??'E_INVALID'
  const field=message.match(/\b(?:preview\.webp|(?:resources|level|art|acceptance|solution|layout)\.json)(?:\/[\w/-]+)?/)?.[0]
  const reason=message.includes('同修订内容冲突')?'同修订内容冲突':field==='preview.webp'?'请核对封面并补拍':'请检查版本文件与清单'
  return [code,field,reason].filter(Boolean).join(' · ')
}
async function loadCatalog({archiveDir,runs,qa,levels='../production/levels',sourceCommit,drafts=[],
  playerDir='dist',observeDir='dist-test',...options}:Config) {
  const approved=approvedScope(options,runs,qa,drafts)
  const catalog=approved?.a.dataRef.startsWith('H10-')?resolve(approved.root,'art-review/catalog'):undefined
  if(approved){
    runs=chronologicalRuns(runs)
    levels=resolve(approved.root,'production/levels')
    sourceCommit=approved.a.source.commit
    playerDir=resolve(approved.root,'site')
    observeDir=resolve(approved.root,'observe')
  }
  const entries:Entry[]=[],items=new Map<string,Revision>()
  const images=new Map<string,{path:string;hash:string}>()
  const checks=new Map<string,(()=>void)[]>()
  const observed=existsSync(resolve(observeDir,'index.html'))?manifest(tree(observeDir)):undefined
  const observeHash=observed?.hash??''
  if(approved&&observeHash!==approved.a.observeHash)throw Error('E_HASH 已审观测包不符')
  if(observed)pin(resolve(archiveDir,'observe',observeHash+'.tsv'),observed.tsv)
  const draftFiles=new Map<string,Buffer>()
  const draftRoots=new Map<string,string>()
  const scopes:[Group,string[]][]=approved?[['current',approved.keys]]:[...groups]
  // Never let a cached draft shadow a registered revision. Older launchers
  // still pass m1-yard, which may also contain stale copies of revision 5.
  const registered=new Set(groups.flatMap(([,keys])=>keys))
  for(const root of new Set(drafts.map(path=>resolve(path)))){
    const folder=basename(dirname(resolve(root)))
    if(basename(root)!=='levels')throw Error('E_PATH 未登记的体验稿目录')
    if(folder==='m1-yard')continue
    if(folder!=='m1-review')throw Error('E_PATH 未登记的体验稿目录')
    const list=suites.current.map(k=>k.split('@')[0]+'@5')
    if(list.some(key=>registered.has(key)))continue
    for(const key of list)draftRoots.set(key,root)
    scopes.push(['draft',list])
  }
  const keys=scopes.flatMap(([,list])=>list)
  for(const [group,list] of scopes) for(const key of list){
    const [id,v]=key.split('@'),revision=Number(v)
    if(entries.some(entry=>entry.key===key))continue
    const e:Entry={id,key,revision,group,seed:0,title:key,goal:'',contentHash:'',playerHash:'',observeHash,coverHash:'',
      summary:'',playable:false,author:[],independent:[],errors:[]}
    entries.push(e)
    e.summary=description(e)
    try{
      if(keys.filter(k=>k===key).length!==1||
        group==='current'&&list.filter(k=>k.split('@')[0]===id).length!==1){
        e.errors.push('目录含重复版本或多个当前候选')
        continue
      }
      const draft=group==='draft'
      const item=await snapshot(draftRoots.get(key)??levels,id,revision,draft,catalog)
      if(approved){
        const m=approved.a.members.find(m=>m.key===key)!
        if(m.content!==item.content.hash||m.delivery!==item.source||m.cover!==item.coverHash||m.seed!==item.level.seed)
          throw Error('E_HASH 已审关卡内容不符')
        item.links=approved.keys
      }
      const restricted=draft||group==='current'
      const missing=item.links.find(k=>restricted?!list.includes(k):!keys.includes(k)||draftRoots.has(k))
      if(missing){e.errors.push('导航目标未在本组登记 '+missing);continue}
      if(draft){
        if(list.some(k=>!item.links.includes(k)))throw Error('E_REF art.json/navigation')
        for(const [name,bytes] of item.data)draftFiles.set(name,bytes)
      }else pin(resolve(archiveDir,'identities',key+'.tsv'),item.content.tsv)
      items.set(key,item)
      const scene=item.level.scene
      e.title=scene.title??item.art?.title??'物理实验 '+revision
      e.goal=scene.task??item.art?.task??'拖动小球移出条纹区'
      e.seed=item.level.seed
      e.contentHash=item.content.hash
      e.coverHash=item.coverHash
      e.playable=true
    }catch(error){
      if(approved)throw error
      e.errors.push(issue(error))
    }
  }
  const published=new Map([...items].filter(([key])=>!draftRoots.has(key)))
  const {siteRoot,siteHash,files,playerHash,verifySite}=archive(archiveDir,published,playerDir,approved?.a)
  for(const e of entries){
    e.playerHash=playerHash
    const missing=items.get(e.key)?.links.filter(key=>!items.has(key))
    if(missing?.length)e.errors.push('关联版本不可用 '+missing.join('、'))
    checks.set(e.key,[])
  }
  // Legacy runs retain operator order. Approved runs use the suite timestamp.
  for(const path of runs) {
    const scope=approved&&path!==runs.at(-1)?{...approved,reissue:undefined}:approved
    const results=await readRun(path,entries,items,levels,images,sourceCommit,scope)
    const bound=entries.filter(e=>results.get(e.key)?.report.proof)
    let mismatch=false
    if(bound.length){
      // R07 records the observation build only. First admission associates
      // the reviewed source run with the published player as a separate fact.
      const binding=resolve(archiveDir,'runs',basename(path)+'.json')
      const identity=JSON.stringify({playerHash,observeHash,commit:sourceCommit,
        content:bound.map(e=>[e.key,e.contentHash]),index:sha(file(resolve(path,'run.tsv'))),
        report:sha(file(resolve(path,'report.json')))})+'\n'
      try{pin(binding,identity)}catch{mismatch=true}
      if(!mismatch)for(const entry of bound)checks.get(entry.key)!.push(()=>{
        if(file(binding).toString()!==identity)throw Error('自检关联清单变化')
      })
    }
    for(const e of entries){
      const audit=results.get(e.key)
      if(audit){
        e.author.push(mismatch?{run:audit.report.run,result:'阻塞',summary:'该次运行已绑定其他版本或证据',
          expected:audit.report.expected,actual:0}:audit.report)
        checks.get(e.key)!.push(audit.verify)
      }
    }
  }
  if(approved){
    const check=attachReceipt(approved,entries,runs.at(-1),options.seal,qa[0])
    for(const e of entries)checks.get(e.key)!.push(check)
    if(options.author)attachAuthors(options.author,approved,entries,items,images,checks)
  }else for(const path of qa){
    try{
      const results=readQA(path,entries,levels)
      for(const e of entries)for(const audit of results.get(e.key)??[]){
        e.independent.push(audit.report)
        checks.get(e.key)!.push(audit.verify)
      }
    }catch{
      const report:Report={run:'独立复验',summary:'独立摘要缺失或格式错误',result:'阻塞',expected:0,actual:0}
      for(const e of entries)e.independent.push(report)
    }
  }
  const bindings=approved&&catalog?attachProduction(approved,options.registry,entries,images):undefined
  function find(key:string){
    const revision=items.get(key),entry=entries.find(e=>e.key===key)
    if(!revision||!entry)throw Error('未找到可用版本')
    return {revision,entry}
  }
  function diff(from:string,to:string) {
    const a=find(from),b=find(to)
    if(a.entry.id!==b.entry.id) throw Error('仅支持同关对照')
    return diffObjects(detail(a.revision,a.entry),detail(b.revision,b.entry))
  }
  async function verify(key:string,checkReports=false){
    const {entry,revision}=find(key)
    verifySite()
    if(approved){
      if(catalog)verifyReview(approved.id)
      else loadApproval(approved.id)
    }
    const fresh=await snapshot(draftRoots.get(key)??levels,entry.id,entry.revision,entry.group==='draft',catalog)
    if(fresh.content.hash!==entry.contentHash||fresh.source!==revision.source||fresh.coverHash!==entry.coverHash)
      throw Error('原始版本变化，请重新登记')
    bindings?.get(key)?.()
    if(checkReports){
      if(observeHash&&manifest(tree(observeDir)).hash!==observeHash)throw Error('观测构建变动')
      for(const check of checks.get(key)!)check()
    }
  }
  function evidence(ref:string) {
    const image=images.get(ref)
    if(!image)return
    const data=file(image.path)
    if(sha(data)!==image.hash)throw Error('截图文件变化')
    return data
  }
  return {entries,siteRoot,siteHash,files,observeDir,draftFiles,diff,verify,evidence,find,cover:(key:string)=>items.get(key)?.cover}
}

export async function createCatalog(config:Config){
  const {find,...current}=await loadCatalog(config)
  const priors=new Map<string,Awaited<ReturnType<typeof loadCatalog>>>()
  // A separate archive keeps historical files and links out of the live site.
  // Only expose matching IDs to the UI. It never registers a comparison batch.
  for(const e of current.entries){
    const parent=e.submission?.handoff?.parent
    if(parent&&config.compare&&parent.approval!==config.compare)throw Error('E_SCOPE 对照与任务父批准号不符')
    const id=parent?.approval??config.compare
    if(!id)continue
    if(!priors.has(id))priors.set(id,await loadCatalog({approved:id,archiveDir:config.archiveDir,runs:[],qa:[]}))
    const prior=priors.get(id)!
    const old=prior.entries.find(v=>v.id===e.id)
    if(parent&&(old?.key!==parent.key||old.submission?.delivery!==parent.hash))throw Error('E_SCOPE 父交付不符')
    if(!old)continue
    e.comparison={id,key:old.key,title:old.title,siteHash:prior.siteHash,
      playerHash:old.playerHash,contentHash:old.contentHash,reviews:[]}
  }
  if(!priors.size)return current
  if(!current.entries.some(e=>e.comparison))throw Error('E_SCOPE 对照快照未包含同 ID 关卡')
  return {...current,async verify(key:string,checkReports=false){
    const parent=find(key).entry.submission?.handoff?.parent
    if(parent)await priors.get(parent.approval)!.verify(parent.key)
    await current.verify(key,checkReports)
  },diff(from:string,to:string){
    const next=find(to)
    if(next.entry.comparison?.key!==from)throw Error('仅支持已登记的同关对照')
    const previous=priors.get(next.entry.comparison.id)!.find(from)
    return diffObjects(detail(previous.revision,previous.entry),detail(next.revision,next.entry))
  }}
}
