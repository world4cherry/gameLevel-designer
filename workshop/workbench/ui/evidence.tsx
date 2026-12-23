import { useState, useEffect, type ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, FileDown, FileText, GitCompare, History, Play } from 'lucide-react'
import type { Change,Item,Report,State,Submission,TrackCount } from '../shared/types'
import { roleResults } from '../shared/reports'
import { decisionLabel, sourceLabel, Notice, Status, result } from './common'
import { api, explain, playerUrl, request } from './runtime'
import { ExperienceRecord } from './experience'

export function Info({label,children}:{label:string,children:ReactNode}){
  return <div className="info"><span>{label}</span><div>{children===''?'无':children??'无'}</div></div>
}

export function Identity({item}:{item:Pick<Item,'batch'|'contentHash'|'playerHash'|'submission'>}){
  const s=item.submission
  return <div className="identity">
    <Info label="送验批次">{item.batch}</Info>
    <Info label="内容摘要">{item.contentHash}</Info>
    <Info label="播放器">{item.playerHash}</Info>
    {s&&<>
      <Info label="已审快照">{s.id}</Info>
      {s.delivery&&<Info label="交付摘要">{s.delivery}</Info>}
      {s.handoff&&<>
        <Info label="接收凭证">{s.handoff.proof}</Info>
        <Info label="任务摘要">{s.handoff.taskHash}</Info>
        <Info label="提案摘要">{s.handoff.proposalHash}</Info>
        <Info label="全检尝试">{s.handoff.attempt}</Info>
      </>}
      <Info label="基座提交">{s.source}</Info>
      <Info label="数据版本">{s.dataRef}</Info>
      <Info label="范围">{s.range}</Info>
      <Info label="必测计划">{s.matrix}</Info>
      <Info label="观测包">{s.observe}</Info>
      {s.authors?.map(a=><Info key={a.run} label="作者证据">{a.run} · {a.proof}</Info>)}
      <Info label="公开封存">{s.seal}</Info>
      <Info label="独立回执">{s.receipt}</Info>
      {s.runs.map(run=>run.reissue&&<div key={run.run}>
        <Info label="报告重出">{run.run} · {run.reissue.reason}</Info>
        <Info label="原报告">{run.reissue.originalResult} · {run.reissue.originalHash}</Info>
        <Info label="重出报告">{run.result} · {run.reportHash}</Info>
      </div>)}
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
        <Info label="结论对照">{r.reissue.originalResult} → {r.result}</Info>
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

function Track({label,count}:{label:string,count?:TrackCount}){
  if(!count)return <Info label={label}>未提供</Info>
  const {passed,failed,expected,blocked,proof,code,image}=count
  const actual=passed+failed+blocked
  return <Info label={label}>
    已测 {actual} / 应测 {expected} · 通过 {passed}<br/>
    失败 {failed} · 阻塞 {blocked} · 未测 {expected-actual}
    {code&&<p>首个异常 · {code}</p>}
    {image&&<a href={'/api/evidence?ref='+encodeURIComponent(image)} target="_blank" rel="noreferrer">查看首错截图</a>}
    {proof&&<details><summary>证据摘要</summary>{proof}</details>}
  </Info>
}

function Tracks({item}:{item:Item}){
  const t=item.tracks
  if(item.trackWarning)return <Notice>{item.trackWarning}</Notice>
  if(!t)return null
  return <section data-testid="test-tracks">
    <h3>同候选分项 · 只读</h3>
    <p className="hint">逻辑和环境按整批列出。受控复演与实时操作分别计数，签收仍按原验收流程办理。</p>
    <Track label="受控逻辑" count={t.logic}/>
    <Track label="受控拾取" count={t.browser}/>
    <Track label="实时普通" count={t.ordinary}/>
    <Track label="实时偏移" count={t.precise}/>
    {t.issue&&<Notice>{t.issue}</Notice>}
    <Track label="环境" count={t.environment}/>
    <Info label="人工验收">{decisionLabel(item)}</Info>
    <details><summary>核对版本与证据</summary>
      <Info label="关卡内容">{item.contentHash}</Info>
      <Info label="正式包">{item.playerHash}</Info>
      <Info label="观测包">{item.observeHash}</Info>
      <Info label="受控包">{t.buildHash}</Info>
      <Info label="受控计划">{t.planHash}</Info>
      <Info label="受控摘要">{t.digest}</Info>
      <Info label="实时运行">{t.run}</Info>
    </details>
  </section>
}

export function Reports({item}:{item:Item}){
  return <>
    <Tracks item={item}/>
    {item.submission&&<Runs title="作者自检" rows={item.selfchecks??[]} empty="未提供"/>}
    <Runs title={item.submission?'集成复测':'作者自检'} rows={item.author}/>
    <Runs title="独立复验" rows={item.independent} qaRun={item.qaRun}/>
    {item.submission&&<ReviewHistory item={item} title="人工意见"/>}
  </>
}

type HistoryItem=Pick<Item,'key'|'reviews'|'archived'|'batch'>
function ReviewHistory({item,archived=false,title}:{item:HistoryItem,archived?:boolean,title?:string}){
  const records=archived?item.archived??[]:item.reviews
  return <section>
    <h3><History/>{title??(archived?'旧批次 · 只读':'验收记录')} <small>{records.length}</small></h3>
    {!records.length && <p className="hint">本版暂无人工意见</p>}
    {records.slice().reverse().map(r=><details key={r.batch} open={!archived}>
      <summary>{r.mode} · {r.operator} · {r.action}</summary>
      <small>{r.time}</small>
      <Info label="事件号">{r.requestId} · 序号 {r.seq}</Info>
      <Info label="意见">{r.comment}</Info>
      {r.experience&&<ExperienceRecord record={r.experience}/>}
      {r.roles&&<Info label="当时结果">作者自检 {r.roles.selfcheck} · 集成复测 {r.roles.integration} · 独立复验 {r.roles.independent}</Info>}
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
      {r.previous && <Info label="原批次">{r.previous}</Info>}
      {r.submission?.handoff?.parent&&<Info label="父事件">{r.submission.handoff.parent.event}</Info>}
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

export function Overview({item,state,report,compare}:{
  item:Item,state:State,report:()=>void,compare?:()=>void
}){
  const handoff=item.submission?.handoff
  const reissue=item.author.at(-1)?.reissue
  return <>
    <section>
      <h3>验收进度<button className="text" onClick={report}>查看报告 <ArrowRight size={14}/></button></h3>
      {item.playable&&<a className="outline" data-testid="blind-play" href={playerUrl(item)}
        target="_blank" rel="noreferrer"><Play size={15}/>无解法提示试玩 <ArrowUpRight size={14}/></a>}
      <ul className="progress">
        {item.submission&&<li>作者自检 <Status value={result(item.selfchecks??[],'未提供')}/></li>}
        <li>{item.submission?'集成复测':'作者自检'} <Status value={result(item.author)}/></li>
        <li>独立复验 <Status value={result(item.independent)}/></li>
        <li>人工验收 <Status value={decisionLabel(item)}/></li>
      </ul>
    </section>
    <section>
      <h3><FileText/>版本信息{handoff?.parent&&compare&&
        <button className="text" onClick={compare}>查看返修对照 <ArrowRight size={14}/></button>}</h3>
      <Info label="来源">{sourceLabel(item,state.rehearsal)}</Info>
      <Info label="随机种子">{String(item.seed)}</Info>
      {handoff?<details><summary>作者说明与建议</summary>
        <Info label="修订说明">{item.summary}</Info>
      </details>:<Info label="修订说明">{item.summary}</Info>}
      {reissue&&<Notice>报告重出 · {reissue.reason}。本批次单独验收。</Notice>}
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

type Handoff=NonNullable<Submission['handoff']>
function RepairNotes({handoff}:{handoff:Handoff}){
  const {order,repair,parent}=handoff
  if(!parent)return null
  return <section data-testid="repair-notes">
    <h3>返修说明</h3>
    <Info label="修订原因">{handoff.changes}</Info>
    {order?order.items.map(issue=>{
      const answer=repair?.items.find(r=>r.id===issue.id)
      const difficulty=answer?.difficulty
      return <details key={issue.id} data-testid="repair-item">
        <summary>{issue.id} · {answer?.status==='addressed'?'已处理':answer?'待负责人裁定':'缺答复'} · {issue.symptom}</summary>
        <Info label="预期">{issue.expected}</Info>
        <Info label="实测">{issue.actual}</Info>
        <Info label="公开证据">{issue.evidence}</Info>
        <Info label="复查用例">种子 {issue.seed} · {issue.cases.join('、')}</Info>
        {answer&&<>
          <Info label="复现">{answer.reproduction}</Info>
          <Info label="原因">{answer.cause}</Info>
          <Info label="判断依据">{answer.confidence}</Info>
          <Info label="改动">{answer.change}</Info>
          <Info label="涉及文件">{answer.files.join('、')}</Info>
          <Info label="验证">{answer.verification}</Info>
          {answer.handoff&&<Notice>待裁定 · {answer.handoff}</Notice>}
          {difficulty&&<>
            <h4>作者难度建议</h4>
            <Info label="重复操作">{difficulty.repeat}</Info>
            <Info label="选择">{difficulty.choices}</Info>
            <Info label="捷径">{difficulty.shortcut}</Info>
            <Info label="参数">{difficulty.parameter}</Info>
            <Info label="可能影响">{difficulty.impact}</Info>
            <Info label="原路径">{difficulty.before}</Info>
            <Info label="改后路径">{difficulty.after}</Info>
            <Info label="观察">{difficulty.observation}</Info>
            <p>请负责人无解法提示试玩，独立评价难度。</p>
          </>}
        </>}
      </details>
    }):<Info label="修改要求">{parent.instruction}</Info>}
    {repair&&<details>
      <summary>局部复查与全检</summary>
      <Info label="局部尝试">{repair.local.attempt}</Info>
      <Info label="用例">{repair.local.cases.join('、')}</Info>
      <Info label="复查摘要">{repair.local.sha256}</Info>
      <Info label="全检尝试">{handoff.attempt}</Info>
    </details>}
  </section>
}

function Pair({item,old}:{item:Item,old:NonNullable<Item['comparison']>}){
  const roles=roleResults(item)
  const parent=item.submission?.handoff?.parent
  // The store filters repairs by parent event. A manual comparison can still
  // contain multiple historical decisions with no designated reference.
  const record=old.reviews.length===1?old.reviews[0]:undefined
  const rows:[string,string|undefined,string][]=[
    ['作者自检',record?.roles?.selfcheck??record?.submission?.authors?.at(-1)?.result,roles.selfcheck],
    ['集成复测',record?.roles?.integration??record?.submission?.runs.at(-1)?.result,roles.integration],
    ['独立复验',record?.roles?.independent,roles.independent],
    ['人工意见',record?(record.action==='退回'?'已退回':record.mode==='演练'?'演练已签收':'已签收'):
      old.reviews.length>1?'多批次':'无记录',decisionLabel(item)]
  ]
  return <section data-testid="comparison">
    <h3><GitCompare/>{old.key} → {item.key}</h3>
    <table className="pair">
      <thead><tr><th>角色</th><th>{parent?'原版':'对照版'}</th><th>{parent?'修改版':'本版'}</th></tr></thead>
      <tbody>
        <tr><th>试玩</th><td>
          <a href={'/api/compare?'+new URLSearchParams({key:item.key})} data-testid="old-play"
            target="_blank" rel="noreferrer" title={old.title}>{old.key} <ArrowUpRight size={14}/></a>
        </td><td>{item.playable?<a href={playerUrl(item)} target="_blank" rel="noreferrer">
          {item.key} <ArrowUpRight size={14}/></a>:'不可用'}</td></tr>
        {rows.map(([title,left,right])=><tr key={title}><th>{title}</th>
          <td><Status value={left??'未知'}/></td><td><Status value={right}/></td></tr>)}
      </tbody>
    </table>
    {parent&&!record&&<Notice>无法核验指定的退回事件，请核对原批次与记录库。</Notice>}
    {record&&<Info label={parent?'退回原文':'旧版意见'}>{record.comment}</Info>}
    <details>
      <summary>批准快照与批次</summary>
      <Info label="旧快照">{old.id}</Info>
      <Info label="本次快照">{item.submission?.id}</Info>
      {parent&&<>
        <Info label="父版交付">{parent.hash}</Info>
        <Info label="原批次">{parent.batch}</Info>
        <Info label="父事件">{parent.event}</Info>
      </>}
      <Info label="本版交付">{item.submission?.delivery}</Info>
      <Info label="本批次">{item.batch}</Info>
    </details>
  </section>
}

export function Versions({item,state,choose}:{item:Item,state:State,choose:(item:Item)=>void}){
  const versions=state.entries.filter(i=>i.id===item.id && i.key!==item.key).sort((a,b)=>b.revision-a.revision)
  const [key,compare]=useState((versions.find(v=>v.group==='history'&&v.revision<item.revision)??versions[0])?.key)
  const base=versions.find(v=>v.key===key)
  const old=item.comparison
  const handoff=item.submission?.handoff
  const parent=handoff?.parent
  if(parent&&!old)return <>
    <Notice>无法打开任务指定的原版 {parent.key}，请核对批准快照和原批次。</Notice>
    <RepairNotes handoff={handoff}/>
  </>
  if(old)return <>
    <Pair item={item} old={old}/>
    {handoff&&<RepairNotes handoff={handoff}/>}
    <h3>实际差异</h3>
    <Changes key={old.id+item.key} from={old.key} to={item.key}/>
    <ReviewHistory title={old.key+' · 旧批次 · 只读'} item={{key:old.key,batch:'',reviews:[],archived:old.reviews}} archived/>
    <ReviewHistory title={item.key+' · 本批次'} item={item}/>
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
