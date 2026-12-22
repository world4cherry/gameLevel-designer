import {existsSync,lstatSync,mkdirSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname,relative,isAbsolute,sep} from 'node:path'
import {execFile} from 'node:child_process'
import {isDeepStrictEqual as same} from 'node:util'
import {file,json,sha} from '../catalog/manifest'
import type {Batch,BatchItem,DeskState,Attempt,Details,Event,Change,ReviewAction} from '../shared/batch-types'
import {readEvidence,type TransferInfo} from './evidence'

type Config={schemaVersion:1,root:string,contents:string,batches:Entry[]}
type Entry={id:string,title:string,plan:string,pin:string,out:string,from?:{batch:string,key:string}}
type Row={index:number,key:string,sha256:string,volume:number,bytes:number,
  status:string,attempts:number,history:(Attempt&{receipt?:string})[],loss:boolean}
type Status={status:string,rows:Row[],pause?:string}
type Options={config:string,home:string,mode:DeskState['mode']}
const digest=(obj:unknown)=>sha(JSON.stringify(obj))
const pin=/^[0-9a-f]{64}$/
const safeId=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/
function requireDesk(ok:unknown,reason:string):asserts ok{
  if(!ok)throw Error(reason)
}
function regular(path:string){
  const s=lstatSync(path)
  requireDesk(s.isFile()&&s.nlink===1&&realpathSync.native(path)===resolve(path),'请使用独立的普通文件')
  return file(path)
}
function folder(path:string){
  requireDesk(lstatSync(path).isDirectory()&&realpathSync.native(path)===resolve(path),'请核对本机目录')
}
function inside(parent:string,child:string){
  const rel=relative(parent,child)
  return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)
}
function config(path:string,home:string):Config{
  const data=json(regular(path))
  const base=dirname(resolve(path))
  requireDesk(data.schemaVersion===1&&typeof data.root==='string'&&pin.test(data.contents)&&
    Array.isArray(data.batches)&&data.batches.length>0&&data.batches.length<=128,'请核对批验配置及工具包摘要')
  const root=resolve(base,data.root)
  const ids=new Set<string>(),roots=[root,resolve(home)]
  const batches=data.batches.map((e:Entry)=>{
    requireDesk(typeof e.id==='string'&&safeId.test(e.id)&&!ids.has(e.id)&&typeof e.title==='string'&&
      !!e.title.trim()&&e.title.length<=80&&typeof e.plan==='string'&&typeof e.out==='string'&&pin.test(e.pin),
      '请检查批次编号、名称、文件与摘要')
    if(e.from!==undefined)requireDesk(e.from&&ids.has(e.from.batch)&&typeof e.from.key==='string','请先登记旧批次')
    const out=resolve(base,e.out)
    requireDesk(roots.every(p=>!inside(p,out)&&!inside(out,p)),'批验输出目录须独立')
    ids.add(e.id)
    roots.push(out)
    return {...e,plan:resolve(base,e.plan),out}
  })
  requireDesk(!inside(root,home)&&!inside(home,root)&&batches.every((b:Entry)=>!roots.some(p=>inside(p,b.plan)||inside(p,path))),
    '工具包、工作台档案、计划和输出须分开存放')
  return {schemaVersion:1,root,contents:data.contents,batches}
}

// The operator chooses the installed kit and its independent pin. Never
// execute a module from the packet, results, or an attempt's private copy.
export function trusted(root:string,contents:string){
  folder(root)
  const manifest=regular(join(root,'CONTENTS.sha256'))
  requireDesk(sha(manifest)===contents,'工具包与登记版本不一致')
  const names=new Set<string>()
  for(const line of manifest.toString().trimEnd().split('\n')){
    const m=/^([0-9a-f]{64})  ([^:\\\r\n]+)$/.exec(line)
    requireDesk(m&&m[2].split('/').every(x=>x&&x!=='.'&&x!=='..')&&!names.has(m[2]),'工具清单无效')
    requireDesk(sha(regular(join(root,m[2])))===m[1],'工具包文件发生变化')
    names.add(m[2])
  }
  for(const n of ['tools/level.mjs','tools/files.mjs','tools/batch.mjs','tools/transfer.mjs','package.json','runtime-manifest.json'])
    requireDesk(names.has(n),'缺少可信批验入口')
  for(const item of readdirSync(root,{recursive:true,withFileTypes:true})){
    if(item.isDirectory())continue
    const path=relative(root,join(item.parentPath,item.name)).split(sep).join('/')
    requireDesk(item.isFile()&&(path==='CONTENTS.sha256'||names.has(path)),'验收端请使用全新解压、无额外文件的独立包')
  }
  return String(json(file(join(root,'package.json'))).version)
}

function journal(dir:string,mode:DeskState['mode']){
  const archive=join(resolve(dir),mode==='正式'?'batch-formal-v1':'batch-drill-v1')
  mkdirSync(archive,{recursive:true})
  const name=(n:number)=>String(n).padStart(8,'0')+'.json'
  function records(){
    folder(archive)
    let prev='0'.repeat(64)
    const events:Event[]=readdirSync(archive).sort().map((n,i)=>{
      requireDesk(n===name(i+1),'批验历史序号异常')
      const record=json(regular(join(archive,n)))
      const {event,hash}=record
      requireDesk(record.mode===mode&&event?.seq===i+1&&hash===digest({prev,mode,event}),'批验历史不完整')
      prev=hash
      return event
    })
    return {events,prev}
  }
  function add(prior:Event[],value:Omit<Event,'time'|'seq'>){
    const {events,prev}=records()
    requireDesk(same(events,prior),'复核历史已更新，请刷新')
    const event={...value,seq:events.length+1,time:new Date().toISOString()}
    writeFileSync(join(archive,name(event.seq)),JSON.stringify({mode,event,hash:digest({prev,mode,event})})+'\n',{flag:'wx'})
  }
  return {records,add}
}

export function projectItem(batch:string,r:Row,d:Details,events:Event[],previous?:Entry['from']):BatchItem{
  const proof=digest([batch,r.key,r.sha256,r.history,r.status,r.loss])
  const log=events.filter(e=>e.batch===batch&&e.key===r.key)
  // A return holds this revision until an explicit reopen. A lost receipt
  // must not silently make it runnable, and restoring a receipt must not
  // resurrect an approval superseded by a newer decision.
  const last=log.at(-1)
  const complete=r.status==='passed'&&!r.loss&&d.graphics&&d.images.length===4&&
    ['1280x720','390x844','360x800','430x932'].every(size=>d.images.some(i=>i.size===size&&i.src&&i.overlay))&&
    d.objects.length>0&&d.objects.every(o=>['review','passed'].includes(o.status))&&
    ['mouse','touch'].every(m=>d.cases.some(c=>c.mode===m))&&d.cases.every(c=>c.status==='passed')
  const decision=last?.action==='return'?'returned':last?.action==='approve'&&last.proof===proof&&complete?'approved':'pending'
  if(last?.action==='approve'&&decision!=='approved')d={...d,issues:[...d.issues,'当前证据未满足复核条件，历史通过记录不再生效。']}
  const actions:ReviewAction[]=[]
  if(decision!=='pending')actions.push('reopen')
  else{
    if(complete)actions.push('approve')
    if(r.attempts>0)actions.push('return')
  }
  const bad=r.loss||['invalid','missing','interrupted'].includes(r.status)
  const functionalError=d.cases.some(c=>c.status==='failed')
  const incomplete=d.cases.some(c=>c.status==='blocked')
  const technical=bad||incomplete&&!functionalError?'blocked':!d.graphics?(r.status==='pending'?'pending':'blocked'):
    r.status==='failed'?'failed':complete?'passed':'blocked'
  return {...d,key:r.key,index:r.index,volume:r.volume,bytes:r.bytes,sha256:r.sha256,
    status:r.status,history:r.history.map(({status,phase,code})=>({status,phase,code})),loss:r.loss,proof,actions,
    previous,events:log,decision,axes:{
      technical,functional:bad||technical==='blocked'?'blocked':functionalError?'failed':decision==='approved'&&complete?'passed':
        decision==='returned'&&complete?'failed':complete?'review':'pending',
      art:bad?'blocked':d.objects.some(o=>o.status==='failed')?'failed':d.images.length?'review':'pending',
      experience:'pending',device:'pending',release:'blocked'}}
}

// The registered link outlives a temporary failure to read the child packet.
// Only a returned parent is locked. Unrelated decisions stay mode-local.
export function lockLinkedReturns(batches:Batch[],entries:Pick<Entry,'from'>[]){
  for(const {from} of entries){
    if(!from)continue
    const old=batches.find(b=>b.id===from.batch)?.rows.find(r=>r.key===from.key)
    if(old?.decision==='returned')old.actions=[]
  }
}

export function allowedCommand(raw:unknown,state:DeskState){
  const c=raw as Change
  requireDesk(c&&typeof c==='object'&&state.token===c.token,'记录已更新，请刷新后再操作')
  const batch=state.batches.find(b=>b.id===c.batch)
  requireDesk(batch&&!batch.problem,'该批次无法操作')
  if(c.action==='run'||c.action==='resume'){
    requireDesk(Object.keys(c).every(k=>['action','token','batch','limit'].includes(k))&&
      (c.limit===undefined||Number.isInteger(c.limit)&&c.limit>=1&&c.limit<=999)&&
      (c.action==='run'?batch.canRun:batch.canResume),'执行范围或状态不符，请刷新')
  }else{
    const row=batch.rows.find(r=>r.key===c.key)
    requireDesk(row?.actions.includes(c.action)&&Object.keys(c).every(k=>['action','token','batch','key','note'].includes(k))&&
      (c.note===undefined||typeof c.note==='string'&&c.note.length<=500)&&
      (c.action==='approve'||!!c.note?.trim()),'不可执行此决定，请检查证据和说明')
  }
  return c
}

function run(root:string,e:Entry,command:Change,batch:Batch){
  const held=batch.rows.filter(r=>r.decision==='returned').map(r=>r.key)
  const args=[resolve('workbench/batch/run.mjs'),JSON.stringify(held),command.action,e.plan,e.pin,e.out]
  if(command.limit!==undefined)args.push(String(command.limit))
  return new Promise<void>((done,reject)=>{
    execFile(process.execPath,args,{cwd:root,env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''},
      windowsHide:true,maxBuffer:64*1024*1024},(error,stdout)=>{
      try{
        const report=JSON.parse(stdout)
        if(report.planHash===e.pin&&(!error||error.code===1))return done()
      }catch{/* Never return raw process output to a browser. */}
      reject(Error('批验未能完成，请核对工具包、可用空间和本机执行记录'))
    })
  })
}
function empty(packet:TransferInfo):Details{
  return {graphics:false,environment:'尚无有效图形证据',objects:[],issues:[],images:[],
    cases:packet.tasks.map(t=>({mode:t.mode,id:t.caseId,kind:t.kind,status:'pending',detail:'待执行或核对证据'}))}
}

export async function openBatch(options:Options){
  const {config:path,mode,home}=options
  const initial=config(path,home)
  const {root,contents}=initial
  const records=journal(home,mode)
  const script='../../tools/batch.mjs'
  const {batchCLI,feedback}=await import(script)
  let entries=initial.batches
  let busy=false
  let images=new Map<string,Buffer>()
  function snapshot(){
    requireDesk(!busy,'批验执行中，请完成后刷新')
    const next=config(path,home)
    requireDesk(next.root===root&&next.contents===contents&&same(next.batches.slice(0,entries.length),entries),
      '已挂载的工具或批次配置变化，请核对后重新启动')
    entries=next.batches
    const version=trusted(root,contents)
    const {events}=records.records()
    const pictures=new Map<string,Buffer>()
    const summaries=new Map<string,Status>()
    const batches:Batch[]=[]
    const keys=new Set<string>()
    for(const e of entries){
      const batch:Batch={id:e.id,title:e.title,pin:e.pin,version,rows:[],status:'pending',canRun:false,canResume:false,canFeedback:false}
      try{
        const planBytes=regular(e.plan)
        requireDesk(sha(planBytes)===e.pin,'计划摘要不符')
        const exists=existsSync(e.out)
        requireDesk(exists||!events.some(event=>event.batch===e.id),'已复核批次的输出目录缺失')
        const report:Status=exists?batchCLI(['status',e.plan,e.pin,e.out],root):
          {...batchCLI(['plan',e.plan],root),status:'pending'}
        const items=json(planBytes).items
        const previous=e.from
        if(previous){
          const parent=batches.find(b=>b.id===previous.batch)
          const old=parent?.rows.find(r=>r.key===previous.key)
          const [oldId,rev]=previous.key.split('@')
          requireDesk(parent&&!parent.problem&&old?.decision==='returned'&&report.rows.length===1&&
            report.rows[0].key.split('@')[0]===oldId&&Number(report.rows[0].key.split('@')[1])>Number(rev),
            '返修须关联已退回的旧修订，且使用同关更高的修订号')
        }
        batch.rows=report.rows.map((r,i)=>{
          requireDesk(r.index===i+1&&!keys.has(r.key.toLowerCase()),'关卡修订重复登记')
          const bytes=regular(join(dirname(e.plan),items[i].file))
          requireDesk(sha(bytes)===items[i].sha256&&r.sha256===items[i].sha256,'移交文件变化')
          const packet:TransferInfo={sha256:r.sha256,...json(bytes).manifest}
          const row=exists?r:{...r,status:'pending',loss:false,history:[],attempts:0}
          let details=empty(packet)
          if(['passed','failed'].includes(row.status)){
            const dir=join(e.out,'volume-'+r.volume,'item-'+r.index,'attempt-'+String(r.attempts).padStart(6,'0'))
            const view=readEvidence(dir,packet,row.status)
            const image=(key:string)=>{
              const data=view.files.get(key)
              requireDesk(data,'截图缺失')
              const hash=sha(data)
              pictures.set(hash,data)
              return '/api/batch-image?proof='+hash
            }
            details={...view.details,images:view.details.images.map(p=>({size:p.size,src:image(p.src),
              overlay:p.overlay?image(p.overlay):undefined}))}
          }
          if(row.loss)details.issues.unshift('历史凭据缺失或变化，请核对原件。')
          return projectItem(e.id,row,details,events,previous)
        })
        for(const r of batch.rows)keys.add(r.key.toLowerCase())
        batch.status=report.status
        batch.pause=report.pause
        batch.canRun=!exists
        batch.canResume=exists&&batch.rows.some(r=>r.status!=='passed'&&r.decision!=='returned')
        batch.canFeedback=exists
        if(exists)summaries.set(e.id,report)
      }catch(error){
        const message=error instanceof Error?error.message:''
        batch.problem=message.startsWith('返修')?message:'批次核验失败，请检查计划、工具版本、重复修订与文件完整性。'
        batch.status='blocked'
      }
      batches.push(batch)
    }
    lockLinkedReturns(batches,entries)
    const state:DeskState={mode,batches,events,token:digest({mode,batches,events})}
    images=pictures
    return {state,summaries}
  }
  return {
    state:()=>snapshot().state,
    image:(proof:string)=>{
      const bytes=images.get(proof)
      requireDesk(bytes&&sha(bytes)===proof,'图像已过期，请刷新')
      return bytes
    },
    feedback:(id:string)=>{
      const report=snapshot().summaries.get(id)
      requireDesk(report,'批次尚无可用反馈')
      return feedback(report)
    },
    async change(raw:unknown){
      const {state}=snapshot()
      const c=allowedCommand(raw,state)
      const entry=entries.find(e=>e.id===c.batch)!
      if(c.action==='run'||c.action==='resume'){
        busy=true
        try{await run(root,entry,c,state.batches.find(b=>b.id===c.batch)!)}finally{busy=false}
      }else{
        const row=state.batches.find(b=>b.id===c.batch)!.rows.find(r=>r.key===c.key)!
        records.add(state.events,{batch:c.batch,key:row.key,proof:row.proof,action:c.action,note:c.note?.trim()??''})
      }
      return snapshot().state
    }
  }
}
