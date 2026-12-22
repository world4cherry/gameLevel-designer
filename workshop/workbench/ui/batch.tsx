import { useEffect, useRef, useState } from 'react'
import {
  Boxes, Check, ClipboardList, Download, ExternalLink, FileClock, FolderGit2,
  Images, Layers, LoaderCircle, Play, RefreshCw, RotateCcw, Search, Undo2
} from 'lucide-react'
import type { Attempt, Axis, Batch, BatchItem, Change, DeskState, ReviewAction } from '../shared/batch-types'
import { Modal, Notice } from './common'
import { api, explain, request, sizes } from './runtime'
import './batch.css'

const axes:Record<Axis,string>={
  technical:'技术',functional:'功能',art:'美术',experience:'体验',device:'真机',release:'发布'
}
const domains=Object.keys(axes) as Axis[]
const labels:Record<string,string>={
  passed:'通过',failed:'失败',pending:'待验',review:'待复核',blocked:'受阻',paused:'暂停',complete:'执行完成',
  interrupted:'中断',invalid:'证据无效',missing:'证据缺失',returned:'已退回',approved:'功能已复核',
  install:'安装',environment:'环境探测',receive:'接收',cover:'采图',check:'用例执行',verified:'复验',evidence:'证据核验',
  mouse:'鼠标',touch:'触摸',solution:'正例',author:'反例',probe:'探测'
}
const label=(s:string)=>Object.hasOwn(labels,s)?labels[s]:s
const actions:Record<Change['action'],string>={
  run:'开始批验',resume:'继续复验',approve:'功能复核通过',return:'退回修改',reopen:'重开复核'
}
const resumeHint='续验时，未执行的关卡优先。系统会跳过已退回和原始批验已通过的关卡。'
const tabs={
  images:['实图与叠图',Images],objects:['物体',Boxes],cases:['用例',ClipboardList],
  history:['尝试与决定',FileClock],version:['版本链',FolderGit2]
} as const
type Tab=keyof typeof tabs
type Select=(batch:string,key?:string)=>void

function Badge({value}:{value:string}){
  const tone=['passed','complete','approved'].includes(value)?'green':
    ['failed','invalid','missing','returned'].includes(value)?'red':
    ['paused','blocked','interrupted','review'].includes(value)?'gold':'gray'
  return <span className={'status '+tone}>{label(value)}</span>
}

function attemptText({status,phase,code}:Attempt){
  return [label(status),phase&&label(phase),code].filter(Boolean).join(' · ')
}

function recovery(row:BatchItem){
  const last=row.history.at(-1)
  if(row.loss)return '历史证据有缺失或变更。请核对原始回执和备份，复验不能补回旧记录。'
  if(row.decision==='returned')return '此修订已退回，续验将跳过本关。请在版本链中核对另交修订。'
  if(last?.status==='interrupted')return '上次执行中断。确认原进程已结束后继续复验，旧尝试将保留。'
  if(last?.code==='E_DISK')return '请先释放输出盘空间，再继续复验。'
  if(last?.phase==='environment')return '请检查浏览器、中文字体及 WebGL 2 环境，排除故障后继续复验。'
  if(last?.status==='failed')return '核对失败阶段和用例后可继续复验。如需改关，请退回并另交新修订。'
}

export function RecordList({row}:{row:BatchItem}){
  return <div className="bd-log">
    <h3>技术尝试 · {row.history.length}</h3>
    {!row.history.length&&<p>暂无尝试记录</p>}
    {row.history.map((item,i)=><p key={i}>
      第 {i+1} 次　{attemptText(item)}{i===row.history.length-1&&'（最近）'}
    </p>)}
    <h3>人工决定 · {row.events.length}</h3>
    {!row.events.length&&<p>此修订暂无人工决定</p>}
    {row.events.map(event=><article key={event.seq}>
      <strong>#{event.seq}　{actions[event.action]}</strong>　<small>{event.time} · {event.batch} / {event.key}</small>
      <p>{event.note||'无补充说明'}</p>
      <details><summary>决定关联的证据摘要</summary><code>{event.proof}</code></details>
    </article>)}
  </div>
}

export function Versions({batch,row,batches,select}:{batch:Batch,row:BatchItem,batches:Batch[],select:Select}){
  const previous=row.previous
  const next=batches.flatMap(b=>b.rows.filter(r=>r.previous?.batch===batch.id&&r.previous.key===row.key)
    .map(r=>({batch:b.id,key:r.key})))
  return <div className="bd-log">
    <div className="bd-line">
      {previous&&<button className="outline" data-testid="batch-previous" onClick={()=>select(previous.batch,previous.key)}>
        查看退回版 · {previous.batch} / {previous.key}
      </button>}
      <strong>当前 · {batch.id} / {row.key}</strong>
      {next.map(r=><button key={r.batch+'/'+r.key} className="outline" onClick={()=>select(r.batch,r.key)}>
        查看另交版 · {r.batch} / {r.key}
      </button>)}
    </div>
    {!next.length&&<p>尚无关联的另交修订。返修请另交新包，登记旧批次与关卡版本后刷新。</p>}
    <dl>
      <dt>版本</dt><dd>{batch.version}</dd>
      <dt>计划摘要</dt><dd><code>{batch.pin}</code></dd>
      <dt>移交包摘要</dt><dd><code>{row.sha256}</code></dd>
      <dt>当前证据摘要</dt><dd><code>{row.proof||'尚无证据'}</code></dd>
      <dt>预计占用</dt><dd>第 {row.volume} 卷 · {Math.ceil(row.bytes/1048576)} MiB</dd>
    </dl>
  </div>
}

export function Results({row,tab}:{row:BatchItem,tab:'objects'|'cases'}){
  const data=row[tab]
  if(!data.length)return <div className="bd-blank">暂无{tabs[tab][0]}记录，请先检查批验进度与失败阶段。</div>
  return <div className="bd-results">
    <p>{data.filter(r=>r.status==='passed').length} / {data.length} 通过</p>
    {data.map((r,i)=><article key={i}>
      <Badge value={r.status}/>
      <div><strong>{'mode' in r?label(r.mode)+' · '+label(r.kind):r.label}</strong>　<code>{r.id}</code>
        <p>{r.detail}</p></div>
    </article>)}
  </div>
}

function Gallery({row,loaded,broken}:{row:BatchItem,loaded:()=>void,broken:()=>void}){
  const [index,show]=useState(0)
  if(!row.images.length)return <div className="bd-blank">暂无实图和碰撞叠图，请检查图形环境与采图记录。</div>
  return <>
    <div className="bd-line bd-sizes">
      {row.images.map(({size},i)=><button key={i} aria-pressed={i===index} onClick={()=>show(i)}>{size}</button>)}
      <small>点击图片查看原尺寸</small>
    </div>
    {row.images.map(({size,src,overlay},i)=><div key={i} hidden={index!==i}>
      <div className="bd-pair">
        {[src,overlay].map((url,j)=>{
          const caption=j?'碰撞叠图':'游戏实图'
          return <figure key={caption}>
            <figcaption>{caption}　{size} {url&&<ExternalLink size={13}/>}</figcaption>
            {url?<a href={url} target="_blank" rel="noreferrer">
              <img alt={row.key+' '+size+' '+caption} src={url} onError={broken} onLoad={loaded}/>
            </a>:<p>未提供{caption}</p>}
          </figure>
        })}
      </div>
    </div>)}
  </>
}

export function reviewReady(row:BatchItem){
  return row.actions.includes('approve') && row.graphics && row.status==='passed' && !row.loss &&
    row.images.length===sizes.length && sizes.every(([w,h])=>row.images.some(p=>p.size===w+'x'+h&&p.src&&p.overlay)) &&
    row.cases.every(c=>c.status==='passed') && ['mouse','touch'].every(mode=>row.cases.some(c=>c.mode===mode))
}

type ItemProps={
  row:BatchItem,batch:Batch,batches:Batch[],select:Select,disabled:boolean,review:(action:ReviewAction)=>void
}
export function Inspection({row,batch,batches,select,disabled,review}:ItemProps){
  const [tab,setTab]=useState<Tab>('images')
  const [loaded,count]=useState(0)
  const [broken,fail]=useState(false)
  const ready=reviewReady(row)&&!broken&&loaded>=sizes.length*2
  const first=row.history.find(h=>h.status!=='passed')
  const last=row.history.at(-1)
  const hint=recovery(row)
  const latest=row.events.at(-1)
  return <section className="bd-box bd-inspection">
    <div className="bd-line">
      <div className="bd-grow"><small>第 {row.volume} 卷　/　序号 {row.index}</small>
        <h2>{row.key} <Badge value={row.decision}/></h2></div>
      {row.actions.includes('reopen')&&<button className="outline" disabled={disabled} data-testid="batch-reopen"
        onClick={()=>review('reopen')}><RotateCcw size={15}/>重开复核</button>}
      {row.actions.includes('return')&&<button className="outline" disabled={disabled} data-testid="batch-return"
        onClick={()=>review('return')}><Undo2 size={15}/>退回修改</button>}
      {row.decision==='pending'&&<button className="primary" disabled={disabled||!ready} data-testid="batch-approve"
        onClick={()=>review('approve')}><Check size={16}/>功能复核通过</button>}
    </div>
    <div className="bd-axes">{domains.map(axis=><div key={axis}>
      <b>{axes[axis]}</b><Badge value={row.axes[axis]}/>
    </div>)}</div>
    <div className="bd-line bd-context">
      <span>原始批验 · {label(row.status)}</span>
      <span>图形 · {row.graphics?'已验证':'未验证'}</span>
      <span>{row.environment||'缺少环境记录'}</span>
      {row.previous&&<button className="text" disabled={disabled} onClick={()=>select(row.previous!.batch,row.previous!.key)}>
        来源 · {row.previous.batch} / {row.previous.key}
      </button>}
    </div>
    {latest&&<p className="bd-recent">最近决定　<b>{actions[latest.action]}</b>　{latest.note}</p>}
    {first&&<button className="text" onClick={()=>setTab('history')}>首个异常　{attemptText(first)} · 查看尝试记录</button>}
    {(hint||row.issues.length>0||broken)&&<Notice>
      {last&&last!==first&&last.status!=='passed'&&<p>最近尝试　{attemptText(last)}</p>}
      {hint&&<p>{hint}</p>}
      {row.issues.map((s,i)=><p key={i}>{s}</p>)}
      {broken&&<p>图片加载失败。请核对原图及版本后刷新，再进行功能复核。</p>}
    </Notice>}
    {row.decision==='pending'&&!ready&&!broken&&<p className="bd-hint">
      {reviewReady(row)?'正在加载图形证据…':'功能复核需完成技术检查、鼠标和触摸用例，并核实四组实图及叠图。'}
    </p>}
    <nav aria-label="关卡详情" className="bd-line bd-tabs">
      {(Object.keys(tabs) as Tab[]).map(id=>{
        const [name,Icon]=tabs[id]
        return <button key={id} aria-pressed={tab===id} data-testid={'batch-'+id} onClick={()=>setTab(id)}>
          <Icon size={16}/>{name}{(id==='cases'||id==='objects')&&<small>{row[id].length}</small>}
        </button>
      })}
    </nav>
    <div hidden={tab!=='images'}><Gallery row={row} loaded={()=>count(n=>n+1)} broken={()=>fail(true)}/></div>
    {(tab==='objects'||tab==='cases')&&<Results row={row} tab={tab}/>}
    {tab==='history'&&<RecordList row={row}/>}
    {tab==='version'&&<Versions batch={batch} row={row} batches={batches} select={select}/>}
  </section>
}

export function Queue({batch,row,select}:{batch:Batch,row:BatchItem,select:Select}){
  const [query,filter]=useState('')
  const [issuesOnly,toggle]=useState(false)
  const rows=batch.rows.filter(r=>r.key.toLowerCase().includes(query.trim().toLowerCase())&&
    (!issuesOnly||r.loss||r.issues.length||r.decision==='returned'||r.axes.technical!=='passed'))
  return <aside className="bd-box bd-queue">
    <div className="bd-line">
      <h2 className="bd-grow">关卡 <small>{rows.length} / {batch.rows.length}</small></h2>
      <button aria-pressed={issuesOnly} onClick={()=>toggle(!issuesOnly)}>需处理</button>
    </div>
    <label><Search size={15}/><input aria-label="搜索关卡" type="search" value={query}
      placeholder="关卡 ID 或修订" onChange={e=>filter(e.target.value)}/></label>
    <div className="bd-list">
      {rows.map(r=><button key={r.key} aria-pressed={r===row} data-testid={'batch-item-'+r.key}
        onClick={()=>select(batch.id,r.key)}>
        <small>#{r.index} · 第 {r.volume} 卷</small><span className="bd-tech">技术 <Badge value={r.axes.technical}/></span>
        <strong>{r.key}</strong>
        <small>{r.history.length} 次尝试　{r.loss?'历史缺证 · ':''}{r.decision==='pending'?'待决定':label(r.decision)}</small>
      </button>)}
      {!rows.length&&<button className="text" onClick={()=>{toggle(false);filter('')}}>无匹配关卡，清空筛选</button>}
    </div>
  </aside>
}

export function Summary({batch,disabled,run}:{batch:Batch,disabled:boolean,run:(limit?:number)=>void}){
  const [limit,setLimit]=useState('')
  const valid=!limit||/^[1-9]\d{0,2}$/.test(limit)
  const rows=batch.rows
  const count=(axis:Axis)=>rows.filter(r=>r.axes[axis]==='passed').length
  const passed=count('technical')
  const failed=rows.filter(r=>r.axes.technical==='failed').length
  const blocked=rows.filter(r=>r.axes.technical==='blocked').length
  const pending=rows.filter(r=>r.axes.technical==='pending').length
  const review=rows.length-passed-failed-blocked-pending
  const losses=rows.filter(r=>r.loss).length
  return <section className="bd-box bd-summary">
    <div className="bd-line">
      <div className="bd-grow">
        <small>{batch.id}　/　{batch.version}　·　原始批验 · {label(batch.status)}</small>
        <h2>{batch.title}</h2>
      </div>
      {(batch.canRun||batch.canResume)&&<>
        <label>本次最多 <input type="text" inputMode="numeric" disabled={disabled} value={limit} placeholder="不限"
          data-testid="batch-limit" aria-invalid={!valid} onChange={e=>setLimit(e.target.value)}/> 关</label>
        <button className="primary" disabled={disabled||!valid} data-testid={batch.canRun?'batch-run':'batch-resume'}
          onClick={()=>run(limit?Number(limit):undefined)}><Play size={15}/>{batch.canRun?actions.run:actions.resume}</button>
      </>}
    </div>
    {!valid&&<Notice>请填写 1 至 999 的整数，留空表示不限关数。</Notice>}
    {batch.problem&&<Notice>{batch.problem}</Notice>}
    {batch.pause&&<Notice>{batch.pause==='space'?'输出盘空间不足，请先释放空间。':'已达到本次关数上限。'}</Notice>}
    {batch.canResume&&<p className="bd-hint">{resumeHint}</p>}
    {rows.length>0&&<>
      <div className="bd-line bd-totals">
        <b>技术通过　{passed} / {rows.length}</b>
        <progress value={passed} max={rows.length} aria-label="技术通过进度"/>
        <span>技术失败　{failed}</span>
        <span>技术受阻　{blocked}</span>
        <span>未执行　{pending}</span>
        {review>0&&<span>待复核　{review}</span>}
        <span>历史缺证　{losses}</span>
        <span>已退回　{rows.filter(r=>r.decision==='returned').length}</span>
      </div>
      <details>
        <summary>整批各项通过数 · 技术通过仅代表约定检查已完成</summary>
        <div className="bd-axes">{domains.map(axis=><div key={axis}>
          <b>{axes[axis]}</b>{count(axis)} / {rows.length}
        </div>)}</div>
      </details>
    </>}
  </section>
}

export function Confirmation({change,mode,close,confirm}:{
  change:Change,mode:DeskState['mode'],close:()=>void,confirm:(change:Change)=>void
}){
  const [note,setNote]=useState('')
  const {action,batch,key,limit}=change
  const execution=action==='run'||action==='resume'
  const required=action==='return'||action==='reopen'
  return <Modal title={actions[action]} close={close}>
    <p>{mode} · {batch} {key&&' / '+key}</p>
    {execution?<p>本次{limit?'最多执行 '+limit+' 关':'不限制关数'}，预计每关约一分钟。{action==='resume'&&resumeHint}将写入新的尝试记录，保留原有证据。请等待任务结束。</p>:<>
      <p>{action==='approve'?'确认已复核本版图形和双端用例。仅记录功能结果，美术、体验、真机和发布仍需分别验收。':
        action==='return'?'将保留退回要求。作者需另交新修订，旧记录继续可查。':
          '此修订将恢复为待复核。新的决定会追加保存，原记录仍可查阅。'}</p>
      <label>{action==='return'?'退回要求':action==='reopen'?'重开原因':'复核说明'}（{required?'必填':'选填'}）
        <textarea data-testid="batch-note" rows={4} required={required} maxLength={500} value={note}
          onChange={e=>setNote(e.target.value)}/></label>
    </>}
    <div className="modal-actions">
      <button className="outline" data-testid="batch-cancel" onClick={close}>取消</button>
      <button className="primary" data-testid="batch-confirm" disabled={required&&!note.trim()}
        onClick={()=>confirm(execution?change:{...change,note:note.trim()})}>确认{actions[action]}</button>
    </div>
  </Modal>
}

export function BatchDesk(){
  const [state,setState]=useState<DeskState>()
  const [generation,renew]=useState(0)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const [selection,choose]=useState({batch:'',key:''})
  const [intent,ask]=useState<Change>()
  const locked=useRef(false)
  async function sync(change?:Change){
    if(locked.current)return
    locked.current=true
    ask(undefined)
    setError('')
    setMessage('')
    setBusy(!change?'正在核对批次与证据…':
      change.action==='run'||change.action==='resume'?'正在执行批验，每关约一分钟。请保持页面打开…':'正在保存决定…')
    try{
      const next=await api<DeskState>(change?'batch-change':'batch-state',change)
      setState(next)
      // A refresh must retry failed image requests even when the proof did not change.
      renew(n=>n+1)
      if(change)setMessage(change.key?'已保存 '+change.key+' 的复核记录':'执行已结束，请核对批次进度与失败记录。')
    }catch(err){setError(explain(err))}
    finally{locked.current=false;setBusy('')}
  }
  useEffect(()=>{document.title='批量验收 · 游戏验收工作台';void sync()},[])
  const batch=state?.batches.find(b=>b.id===selection.batch)??state?.batches[0]
  const row=batch?.rows.find(r=>r.key===selection.key)??batch?.rows[0]
  if(!state||!batch)return <div className="startup">
    <Layers size={32}/><h1>批量验收工作台</h1>
    <p>{error||busy||'尚未登记批次，请先核对批验配置。'}</p>
    <button className="outline" disabled={!!busy} onClick={()=>sync()}>重新加载</button>
  </div>
  const select:Select=(batch,key='')=>{
    if(locked.current)return
    if(key&&!state.batches.some(b=>b.id===batch&&b.rows.some(r=>r.key===key))){
      setMessage('找不到关联版本 '+batch+' / '+key+'，请核对批次登记。')
      return
    }
    choose({batch,key})
    setMessage('')
  }
  const disabled=!!busy||!!error
  async function download(id:string){
    if(locked.current)return
    locked.current=true
    setBusy('正在生成脱敏反馈…')
    setMessage('')
    try{
      const response=await request('batch-feedback?id='+encodeURIComponent(id))
      const url=URL.createObjectURL(await response.blob())
      const a=document.createElement('a')
      a.href=url
      a.download='batch-feedback.json'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(url),10000)
      setMessage('已请求下载脱敏反馈。仅含阶段、状态、错误类别和统计等固定字段。')
    }catch(err){setError(explain(err))}
    finally{locked.current=false;setBusy('')}
  }
  const target={batch:batch.id,token:state.token}
  return <div className="bd">
    <header className="bd-line">
      <span className="logo"><Layers size={21}/></span>
      <h1>批量验收工作台</h1><b className={state.mode==='正式'?'formal':'demo'}>{state.mode} · 仅本机</b>
      <select aria-label="切换批次" data-testid="batch-select" value={batch.id} disabled={!!busy}
        onChange={e=>select(e.target.value)}>
        {state.batches.map(b=><option key={b.id} value={b.id}>{b.title} · {b.id}</option>)}
      </select>
      <button className="outline" data-testid="batch-refresh" disabled={!!busy} onClick={()=>sync()}>
        <RefreshCw size={15}/>刷新
      </button>
      <button className="outline" data-testid="batch-feedback" disabled={disabled||!batch.canFeedback}
        onClick={()=>download(batch.id)}><Download size={15}/>下载脱敏反馈</button>
    </header>
    <main>
      {error&&<Notice>{error}　请刷新核对最新记录后再操作。</Notice>}
      {busy&&<div className="bd-line bd-message" role="status" data-testid="batch-busy"><LoaderCircle size={16}/>{busy}</div>}
      {message&&<div className="bd-message" role="status">{message}</div>}
      <Summary key={batch.id} batch={batch} disabled={disabled}
        run={limit=>ask({...target,action:batch.canRun?'run':'resume',limit})}/>
      {row?<div className="bd-grid">
        <Queue key={batch.id} batch={batch} row={row} select={select}/>
        <Inspection key={batch.id+'/'+row.key+'/'+generation} row={row} batch={batch}
          batches={state.batches} disabled={disabled} select={select}
          review={action=>ask({...target,action,key:row.key})}/>
      </div>:<div className="bd-blank">暂无可核验关卡。请核对交件、计划摘要与返修批次的退回记录。</div>}
    </main>
    {intent&&<Confirmation change={intent} mode={state.mode} close={()=>ask(undefined)} confirm={sync}/>}
  </div>
}
