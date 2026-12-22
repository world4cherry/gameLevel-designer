import {useEffect,useState} from 'react'
import {Box,RefreshCw,Check,Undo2,Layers} from 'lucide-react'
import type {ReviewState} from '../art/review'
import {api,explain} from './runtime'
import './art.css'

const angles:Record<string,string>={default:'默认',front:'正面',side:'侧面',top:'俯视',oblique:'斜视 45°',low:'低视角'}
const dimensions=(v:number[])=>v.map(x=>Number(x.toFixed(4))).join(' × ')+' m'
const details=(v:unknown)=><pre>{JSON.stringify(v,null,2)}</pre>
export function ArtDesk(){
  const [state,setState]=useState<ReviewState>(),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [index,select]=useState(0),[shot,show]=useState(0),[scene,context]=useState(false)
  const [name,reviewer]=useState(''),[note,comment]=useState(''),[broken,missing]=useState(false)
  async function load(data?:object){
    setBusy(true)
    setError('')
    try{
      const next=await api<ReviewState>(data?'art-decision':'art-state',data)
      if(state&&state.proof!==next.proof){select(0);show(0);context(false)}
      setState(next)
      comment('')
      missing(false)
    }catch(e){setError(explain(e));if(!data)setState(undefined)}
    finally{setBusy(false)}
  }
  useEffect(()=>{document.title='三维样板复核 · 游戏验收工作台';void load()},[])
  if(!state)return <div className="startup"><Box size={36}/><h1>三维样板复核</h1>
    <p>{error||'正在核对模型、采集记录和样板…'}</p><button disabled={busy} onClick={()=>load()}>重新核对</button></div>
  const row=state.rows[index],sample=state.stage==='sample'
  const views=state.views.map((v,i)=>({...v,i})).filter(v=>v.objectId===(scene?null:row.id))
  const view=views[shot]??views[0]
  const url='/api/art-image?proof='+state.proof+'&index='+view.i
  const commit=(action:'confirm'|'return')=>{
    const label=action==='confirm'?'确认':'退回'
    if(window.confirm(state.mode+' · '+label+'「'+row.id+'」？本次记录将保留。'))
      void load({action,target:row.id,reviewer:name,note,proof:state.proof,seq:state.seq})
  }
  const disabled=busy||!name.trim()||!note.trim()||!!error
  return <div className="art-desk">
    <header><Box size={24}/><h1>三维样板复核</h1><b>{state.mode}</b>
      <span>{state.key}　·　{state.version}　·　{sample?'代表样板':'正式实例'}</span>
      <button className="outline" disabled={busy} onClick={()=>load()}><RefreshCw size={15}/>核对版本</button>
    </header>
    <div className="art-grid">
      <aside><h2>本次送审　{state.rows.filter(r=>r.status==='已确认').length} / {state.rows.length}</h2>
        {state.rows.map((r,i)=><button key={r.id} aria-pressed={index===i} onClick={()=>{
          select(i);show(0);context(false);comment('')
        }}><strong>{r.id}</strong><small>{r.sample.category} · v{r.sample.version}</small><span>{r.status}</span></button>)}
        <p>{sample?'样板确认只适用于同一份样板定义及播放器。':
          state.complete&&state.mode==='演练'?'演练已完成，仅保留演练决定。':state.eligible?'本批实例已复核，仍需独立验收及发行批准。':'尚未完成实例复核。'}</p>
        {state.missing.length>0&&<details><summary>本次未覆盖 {state.missing.length} 项</summary>{state.missing.join('、')}</details>}
        <small>证据 {state.proof.slice(0,12)} · 仅本机</small>
      </aside>
      <section>
        <div className="art-switch">{['物体','场景'].map((label,i)=>
          <button key={label} aria-pressed={scene===!!i} onClick={()=>{context(!!i);show(0)}}>{label}</button>)}</div>
        <div className="art-shots">{views.map((v,i)=><button key={v.i} aria-pressed={v.i===view.i} onClick={()=>show(i)}>
          {angles[v.view]??v.view.replace('interaction-','交互 ')}{scene?' · '+v.viewport.width:''}</button>)}</div>
        <div className="art-pair">{['原图','碰撞叠图'].map((v,i)=>
          <figure key={v}><figcaption><Layers size={14}/> {v}</figcaption>
            <a href={url+'&overlay='+i} target="_blank" rel="noreferrer"><img onError={()=>missing(true)}
              src={url+'&overlay='+i} alt={row.id+' '+v}/></a></figure>)}</div>
        <p>{view.viewport.width} × {view.viewport.height}　·　物理步 {view.tick}　·　{view.colliderCount} 个碰撞体　·　点击图像查看原尺寸</p>
        <details><summary>相机及图像摘要</summary>{details(view)}</details>
        <h2>结构与接触检查</h2>
        {!row.issues.length&&<p>未发现待处理的自动检查项，仍需核对画面与样板。</p>}
        {row.issues.map((issue,i)=><details key={i} className={issue.status==='fail'?'art-fail':''}>
          <summary>{issue.status==='fail'?'违规':'复核'} · {issue.rule}　{issue.next}</summary>{details(issue)}</details>)}
        {!row.checks.some(c=>c.code==='pick')&&<p>该对象没有声明命中的成功取点证据。请单独核对是否需要拾取，样板阶段不替代输入验收。</p>}
        <details><summary>全部量测与部件</summary>{details(row.object)}{details(row.checks)}</details>
      </section>
      <aside><h2>{row.id}　·　{row.status}</h2>
        <strong>{row.sample.category}　v{row.sample.version}</strong>
        <p>参考　{row.sample.reference}</p><p>样板尺寸　{dimensions(row.sample.size)}</p>
        <p>基准 XYZ　{dimensions(row.object.natural)}</p>
        <p>样板轴序　{row.sample.axes.join(' / ').toUpperCase()}</p><p>刚体局部 XYZ　{dimensions(row.object.size)}</p><p>比例容差　{Number((100*row.sample.tolerance).toFixed(3))}%</p>
        <details><summary>样板、轴向及例外</summary>{details(row.sample)}</details>
        {!sample&&<p>样板决定　{row.reference?.action==='confirm'?'已确认':'未确认或已退回'}</p>}
        {row.blocked&&<p className="art-fail">存在明确违规或缺少已确认样板，请退回修订。</p>}
        {row.decision&&<p>上次决定　{row.decision.reviewer} · {row.decision.note}</p>}
        <label>复核人<input maxLength={80} value={name} onChange={e=>reviewer(e.target.value)}/></label>
        <label>判断依据或退回要求<textarea value={note} maxLength={1200} rows={4} onChange={e=>comment(e.target.value)}
          placeholder="核对比例、接地、结构和例外，记录判断依据"/></label>
        <div className="art-switch"><button className="outline" disabled={disabled} onClick={()=>commit('return')}><Undo2 size={16}/>退回</button>
          <button className="primary" disabled={disabled||row.blocked||broken} onClick={()=>commit('confirm')}>
            <Check size={16}/>{row.componentValid&&row.status!=='已确认'?'复核场景':sample?'确认样板':'确认实例'}</button></div>
        {(error||broken)&&<p role="alert" className="art-fail">{error||'画面加载失败，请核对版本。'}</p>}
        <details><summary>本修订历史记录 · {state.history.length}</summary>{state.history.map(h=>
          <p key={h.index}>{h.target} · {h.action==='return'?'退回':'确认'} · {h.reviewer}<br/>{h.note}<br/><small>{h.at} · {h.proof.slice(0,12)}</small></p>)}</details>
      </aside>
    </div>
  </div>
}
