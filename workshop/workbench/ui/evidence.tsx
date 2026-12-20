import { useState, useEffect, type ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, FileDown, FileText, GitCompare, History, Play } from 'lucide-react'
import type { Change,Item,Report,State } from '../shared/types'
import { decisionLabel, sourceLabel, Notice, Status, result } from './common'
import { api, explain, request } from './runtime'

export function Info({label,children}:{label:string,children:ReactNode}){
  return <div className="info"><span>{label}</span><div>{children || '无'}</div></div>
}

export function Identity({item}:{item:Pick<Item,'batch'|'contentHash'|'playerHash'|'submission'>}){
  const s=item.submission
  return <div className="identity">
    <Info label="送验批次">{item.batch}</Info>
    <Info label="内容摘要">{item.contentHash}</Info>
    <Info label="播放器">{item.playerHash}</Info>
    {s&&<>
      <Info label="已审快照">{s.id}</Info>
      <Info label="基座提交">{s.source}</Info>
      <Info label="数据版本">{s.dataRef}</Info>
      <Info label="范围">{s.range}</Info>
      <Info label="必测计划">{s.matrix}</Info>
      <Info label="观测包">{s.observe}</Info>
      {s.authors?.map(a=><Info key={a.run} label="作者证据">{a.run} · {a.proof}</Info>)}
      <Info label="公开封存">{s.seal}</Info>
      <Info label="独立回执">{s.receipt}</Info>
    </>}
  </div>
}

function Runs({title,rows,empty,qaRun}:{title:string,rows:Report[],empty?:'未提供',qaRun?:string}){
  return <section className="runs">
    <h3>{title}<Status value={result(rows,empty)}/></h3>
    {!rows.length && <p className="hint">尚无匹配本版的{title}记录</p>}
    {rows.slice().reverse().map((r,index)=><details key={r.run+'-'+index} open={!index}>
      <summary>{index?'历史':'最新'} · {r.actual} / {r.expected} 局　{r.result}</summary>
      {qaRun?<><Info label="独立执行">{qaRun}</Info><Info label="关联集成">{r.run}</Info></>:
        <div className="mono">{r.run}</div>}
      <p>{r.summary}</p>
      {r.extras?.map(x=><p key={x.label}>{x.label} · {x.actual} / {x.expected} 局</p>)}
      {r.reportHash&&<Info label="报告摘要">{r.reportHash}</Info>}
      {r.reissue&&<>
        <Info label="报告重出">{r.reissue.folder} · {r.reissue.reason}</Info>
        <Info label="原报告">{r.reissue.originalResult} · {r.reissue.originalHash}</Info>
      </>}
      {r.cases?.map((c,i)=><details key={i} className="case">
        <summary>{c.result}　{c.name}</summary>
        <small>{c.mode} · {c.viewport} · 种子 {c.seed}</small>
        <p>{c.detail}</p>
        {c.image && <a href={'/api/evidence?ref='+encodeURIComponent(c.image)} target="_blank" rel="noreferrer">
          查看证据截图 <ArrowUpRight size={14}/>
        </a>}
      </details>)}
    </details>)}
  </section>
}

export function Reports({item}:{item:Item}){
  return <>
    {item.submission&&<Runs title="作者自检" rows={item.selfchecks??[]} empty="未提供"/>}
    <Runs title={item.submission?'集成复测':'作者自检'} rows={item.author}/>
    <Runs title="独立复验" rows={item.independent} qaRun={item.qaRun}/>
  </>
}

type HistoryItem=Pick<Item,'key'|'reviews'|'archived'|'batch'>
function ReviewHistory({item,archived=false}:{item:HistoryItem,archived?:boolean}){
  const records=archived?item.archived??[]:item.reviews
  return <section>
    <h3><History/>{archived?'旧批次 · 只读':'验收记录'} <small>{records.length}</small></h3>
    {!records.length && <p className="hint">本版暂无人工意见</p>}
    {records.slice().reverse().map(r=><details key={r.batch} open={!archived}>
      <summary>{r.mode} · {r.operator} · {r.action}</summary>
      <small>{r.time}</small>
      <Info label="意见">{r.comment}</Info>
      {r.h01&&<>
        <Info label="体验确认">{r.h01.checks.join('、')}</Info>
        <Info label="样板偏离">{r.h01.style}</Info>
        <Info label="生产复查">{r.h01.production}</Info>
      </>}
      {r.action==='退回' && <>
        <Info label="复现步骤">{r.steps}</Info>
        <Info label="预期">{r.expected}</Info>
        <Info label="实测">{r.actual}</Info>
        <Info label="证据">{r.evidence}</Info>
        <Info label="责任人">{r.owner}</Info>
        <Info label="重测范围">{r.retest}</Info>
      </>}
      <Info label="视口">{r.viewport}</Info>
      <Info label="关联报告">{r.reports.join('、')}</Info>
      {r.previous && <Info label="关联修订">{r.previous}</Info>}
      <Identity item={r}/>
      {r.siteHash && <a href={'/api/archive?'+new URLSearchParams({key:r.key,batch:r.batch})}
        target="_blank" rel="noreferrer">回看当时的试玩包 <ArrowUpRight size={14}/></a>}
      {archived && <Export item={item} batch={r.batch}/>}
    </details>)}
  </section>
}

export function Export({item,batch}:{item:HistoryItem,batch?:string}){
  const [error,fail]=useState('')
  const [working,setWorking]=useState(false)
  async function download(){
    fail('')
    setWorking(true)
    try{
      const response=await request('export?'+new URLSearchParams({key:item.key,batch:batch??item.batch}))
      const blob=await response.blob()
      const data=JSON.parse(await blob.text())
      if(data?.record?.batch!==(batch??item.batch)||data.record.key!==item.key)throw Error('导出版本不符，请刷新后重试')
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob)
      link.download=item.key+'-'+data.mode+'-'+data.record.batch+'-记录.json'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),60_000)
    }catch(err){fail(explain(err))}finally{setWorking(false)}
  }
  return <>
    <button className="text" data-testid={batch?'export-previous':'export'} disabled={working||(!batch&&!item.reviews.length)} onClick={download}><FileDown size={15}/>{batch?'导出旧批次记录':'导出记录'}</button>
    {error&&<Notice>{error}</Notice>}
  </>
}

export function Overview({item,state,report}:{
  item:Item,state:State,report:()=>void
}){
  return <>
    <section>
      <h3>验收进度<button className="text" onClick={report}>查看报告 <ArrowRight size={14}/></button></h3>
      <ul className="progress">
        {item.submission&&<li>作者自检 <Status value={result(item.selfchecks??[],'未提供')}/></li>}
        <li>{item.submission?'集成复测':'作者自检'} <Status value={result(item.author)}/></li>
        <li>独立复验 <Status value={result(item.independent)}/></li>
        <li>人工验收 <Status value={decisionLabel(item)}/></li>
      </ul>
    </section>
    <section>
      <h3><FileText/>版本信息</h3>
      <Info label="来源">{sourceLabel(item,state.rehearsal)}</Info>
      <Info label="随机种子">{String(item.seed)}</Info>
      <Info label="修订说明">{item.summary}</Info>
      <details>
        <summary>批次与完整哈希</summary>
        <Identity item={item}/>
        <Info label="观测构建">{item.observeHash}</Info>
        <Info label="封面">{item.coverHash}</Info>
        <Info label="站点">{state.siteHash}</Info>
      </details>
    </section>
    <ReviewHistory item={item}/>
    <Export item={item}/>
    {!!item.archived?.length && <ReviewHistory item={item} archived/>}
  </>
}

function Changes({from,to}:{from:string,to:string}){
  const [error,fail]=useState('')
  const [changes,save]=useState<Change[]>()
  useEffect(()=>{
    const ctrl=new AbortController()
    api<Change[]>('diff?'+new URLSearchParams({from,to}),undefined,ctrl.signal)
      .then(save).catch(err=>{if(!ctrl.signal.aborted)fail(explain(err))})
    return ()=>ctrl.abort()
  },[from,to])
  return <>
    {error?<Notice>{error}</Notice>:!changes?<p>比对中…</p>:
      (['新增','删除','修改','未变'] as const).map(kind=>{
        const list=changes.filter(c=>c.kind===kind)
        return <details key={kind}>
          <summary>{kind} · {list.length}</summary>
          {list.map((c,i)=><div className="change" key={i}>
            <b>{c.path}</b>
            {kind!=='新增' && <Info label="原值">{c.before}</Info>}
            {kind!=='删除' && <Info label="现值">{c.after}</Info>}
          </div>)}
        </details>
      })}
  </>
}

function Diff({from,to}:{from:Item,to:Item}){
  return <>
    <h3><GitCompare/>{from.key} → {to.key}</h3>
    <Info label="修订说明">{to.summary}</Info>
    <Info label="作者自检">{result(from.author)} → {result(to.author)}</Info>
    <Info label="独立复验">{result(from.independent)} → {result(to.independent)}</Info>
    <Info label="人工决定">{decisionLabel(from)} → {decisionLabel(to)}</Info>
    <Changes from={from.key} to={to.key}/>
    <h4>{from.key}</h4>
    <ReviewHistory item={from}/>
    <h4>{to.key}</h4>
    <ReviewHistory item={to}/>
  </>
}

export function Versions({item,state,choose}:{item:Item,state:State,choose:(item:Item)=>void}){
  const versions=state.entries.filter(i=>i.id===item.id && i.key!==item.key).sort((a,b)=>b.revision-a.revision)
  const [key,compare]=useState((versions.find(v=>v.group==='history'&&v.revision<item.revision)??versions[0])?.key)
  const base=versions.find(v=>v.key===key)
  const old=item.comparison
  if(old)return <>
    <h3><GitCompare/>{old.key} → {item.key}</h3>
    <Info label="旧快照">{old.id}</Info>
    <Info label="本次快照">{item.submission?.id}</Info>
    <a className="outline" href={'/api/compare?'+new URLSearchParams({key:item.key})}
      target="_blank" rel="noreferrer"><Play size={15}/>打开旧站 · {old.title} <ArrowUpRight size={14}/></a>
    <Changes key={old.id+item.key} from={old.key} to={item.key}/>
    <ReviewHistory item={{key:old.key,batch:'',reviews:[],archived:old.reviews}} archived/>
    <ReviewHistory item={item}/>
  </>
  if(!base)return <p className="hint">暂无其他修订可供对照</p>
  return <>
    <div className="compare">
      <select aria-label="对比版本" value={key} onChange={e=>compare(e.target.value)}>
        {versions.map(v=><option key={v.key} value={v.key}>{v.key} · {sourceLabel(v,state.rehearsal)}</option>)}
      </select>
      <button className="outline" onClick={()=>choose(base)}><Play size={15}/>试玩该版</button>
    </div>
    <Diff key={key} from={base} to={item}/>
  </>
}
