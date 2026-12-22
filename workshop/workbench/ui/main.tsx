import {BatchDesk} from './batch'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Box, Check, ChevronDown, CircleHelp, FlaskConical, Gamepad2, Link2, Maximize, Minimize, Monitor,
  RefreshCw, RotateCcw, ScanLine, Smartphone, Undo2
} from 'lucide-react'
import type { State,Item,Decision } from '../shared/types'
import { Inspector } from '../inspect/Inspector'
import { Catalog, Modal, Notice, Status, sourceLabel, decisionLabel } from './common'
import { Overview, Reports, Versions } from './evidence'
import { DecisionForm } from './decision'
import { api, explain, fit, initialItem, playerUrl, readFrame, shareLink, sizes, type Frame } from './runtime'
import './style.css'
import { ArtDesk } from './art'

const tabs={overview:'验收',reports:'报告',versions:'版本',inspect:'检查'}
const pending:Frame={key:'',ready:false,error:''}

function App(){
  const [state,update]=useState<State>()
  const [error,fail]=useState('')
  useEffect(()=>{
    api<State>('state').then(update).catch(err=>fail(explain(err)))
  },[])
  if(!state?.entries.length) return <div className="startup">
    <Box size={38}/><h1>游戏验收工作台</h1>
    {error||state?<><p>{error||state?.warning||'没有可用的关卡，请检查目录后重试'}</p>
      <button className="primary" onClick={()=>location.reload()}>重新加载</button></>:<p>正在核对版本目录…</p>}
  </div>
  const first=initialItem(state.entries,location.search)
  if(!first)return <div className="startup">
    <Box size={38}/><h1>无法打开指定版本</h1>
    <p role="alert" data-testid="unknown-version">链接中的版本未登记、尚未挂载或参数有误。请核对地址，或返回关卡目录重新选择。</p>
    <a className="primary" href="/desk/">返回关卡目录</a>
  </div>
  return <Workspace state={state} update={update} first={first}/>
}

function Workspace({state,update,first}:{state:State,update:(state:State)=>void,first:Item}){
  const [key,select]=useState(first.key)
  const [group,setGroup]=useState(first.group)
  const [session,restart]=useState({id:0,key:first.key})
  const [viewport,size]=useState(0)
  const [diagnose,diagnostics]=useState(false)
  const [tab,show]=useState<keyof typeof tabs>('overview')
  const [focus,maximize]=useState(false)
  const [modal,open]=useState<'help'|'share'|'rehearse'|''>('')
  const [intent,decide]=useState<{item:Item,action:Decision['action']}>()
  const [warning,warn]=useState('')
  const [sharing,shareBusy]=useState(false)
  const [switching,changeBusy]=useState(false)
  const [link,shareUrl]=useState('')
  const [toast,announce]=useState('')
  const [frame,report]=useState(pending)
  const [bounds,resize]=useState({width:0,height:0})
  const frameRef=useRef<HTMLIFrameElement>(null)
  const surface=useRef<HTMLDivElement>(null)
  const item=state.entries.find(i=>i.key===key)??first
  const playing=state.entries.find(i=>i.key===session.key)
  const src=playing?playerUrl(playing,diagnose):''
  const {w,h,scale}=fit(bounds.width,bounds.height,viewport)
  const ready=frame.ready && frame.key===item.key && item.playable && !frame.error
  const issue=!playing?.playable?'运行清单异常，无法启动此版':frame.error
  const pair=state.rehearsal
  const next=pair&&(pair.selected===pair.candidate?pair.baseline:pair.candidate)
  const source=sourceLabel(item,pair)

  function launch(target:Item){
    report(pending)
    select(target.key)
    setGroup(target.group)
    restart(prev=>({id:prev.id+1,key:target.key}))
    open('')
    warn('')
  }

  function changeMode(next:boolean){
    if(diagnose===next || !confirm('切换模式将重新开始本局，是否继续？'))return
    diagnostics(next)
    show(next?'inspect':'overview')
    launch(item)
  }

  function valid(target:Item){
    const record=readFrame(frameRef.current,diagnose)
    return record.ready && record.key===target.key && !record.error && target.playable
  }

  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>resize({
      width:entry.contentRect.width,height:entry.contentRect.height
    }))
    observer.observe(surface.current!)
    return ()=>observer.disconnect()
  },[])

  useEffect(()=>{
    if(!src)return
    let last=pending
    let start=performance.now()
    const timer=setInterval(()=>{
      const value=readFrame(frameRef.current,diagnose)
      const target=state.entries.find(i=>i.key===value.key)
      if(value.key && !target?.playable) {
        value.error='无法核对当前关卡与版本'
        value.ready=false
      }else if(target && value.key!==last.key){
        select(target.key)
        setGroup(target.group)
      }
      if(last.ready || last.key!==value.key) start=performance.now()
      if(!value.ready && !value.error && performance.now()-start>20_000)
        value.error='游戏载入超时，请检查资源与 WebGL 支持'
      if(last.key!==value.key || last.ready!==value.ready || last.error!==value.error){
        report(value)
        last=value
      }
    },100)
    return ()=>clearInterval(timer)
  },[session,src,diagnose,state])

  useEffect(()=>{
    const url=new URL(location.href)
    url.searchParams.set('key',key)
    history.replaceState(history.state,'',url)
    setGroup(item.group)
    if(modal==='share')open('')
  },[key,item.group])

  useEffect(()=>{
    if(!toast)return
    const timer=setTimeout(()=>announce(''),3200)
    return ()=>clearTimeout(timer)
  },[toast])

  useEffect(()=>{
    function leave(e:KeyboardEvent){if(e.key==='Escape')maximize(false)}
    window.addEventListener('keydown',leave)
    return ()=>window.removeEventListener('keydown',leave)
  },[])

  async function share(){
    if(!valid(item))return
    warn('')
    shareUrl('')
    shareBusy(true)
    try{
      const {url}=await shareLink(item)
      if(!valid(item))return
      try{
        await navigator.clipboard.writeText(url)
        if(!valid(item))return
        announce('已复制 '+item.key+' 的试玩链接')
      }catch{
        if(!valid(item))return
        shareUrl(url)
        open('share')
      }
    }catch(err){
      if(!valid(item))return
      warn(explain(err))
      open('share')
    }finally{shareBusy(false)}
  }

  async function rehearse(renew:boolean){
    if(!renew&&!next)return
    const note=renew?'新建演练批次，旧批次的决定仍可查阅和导出。继续？':
      '将当前演练候选整组切换至第 '+next+' 修订，已有意见转为只读历史。继续？'
    if(switching||!confirm(note))return
    changeBusy(true)
    try{
      const fresh=renew?await api<State>('fresh',{}):await api<State>('rehearse',{revision:next})
      const target=fresh.entries.find(i=>!renew&&i.id===item.id && i.group==='current')??
        fresh.entries.find(i=>i.group==='current')
      if(!target)throw Error('未找到切换后的演练候选')
      update(fresh)
      launch(target)
      show('overview')
      announce(renew?'新一轮演练已开始':'已切换至第 '+next+' 修订')
    }catch(err){warn(explain(err))}finally{changeBusy(false)}
  }

  return <div className={'workbench'+(focus?' focus':'')}>
    <header className="topbar">
      <div className="brand"><span className="logo"><Box size={23} strokeWidth={2.2}/></span>
        <b>小小物境</b><i/><h1>游戏验收工作台</h1>
      </div>
      <div className="tools">
        {state.mode==='演练'?<button className="demo" data-testid="demo" onClick={()=>{warn('');open('rehearse')}}>
          <FlaskConical size={15}/>演练模式<ChevronDown size={13}/>
        </button>:<strong className="formal">正式验收</strong>}
        <button className="icon reload" title="刷新工作台" aria-label="刷新工作台" onClick={()=>location.reload()}><RefreshCw/></button>
        <button className="icon" aria-label="使用说明" title="使用说明" onClick={()=>open('help')}><CircleHelp/></button>
        <button className="primary" disabled={!ready||sharing} onClick={share} data-testid="share">
          <Link2 size={17}/>{sharing?'核对中…':'复制试玩链接'}
        </button>
      </div>
    </header>

    <Catalog group={group} setGroup={setGroup} items={state.entries} selected={item.key} choose={launch} pair={pair}/>

    <main className="preview" id="preview">
      <div className="controls">
        <div className="segmented">
          <button data-testid="play" aria-pressed={!diagnose} onClick={()=>changeMode(false)}><Gamepad2 size={17}/>玩家试玩</button>
          <button data-testid="diagnose" aria-pressed={diagnose} onClick={()=>changeMode(true)}><ScanLine size={16}/>诊断</button>
        </div>
        <div className="devices">
          <label className="simple-select screen">
            {w>h?<Monitor size={16}/>:<Smartphone size={16}/>} {w} × {h} <ChevronDown size={14}/>
            <select value={viewport} aria-label="模拟视口" data-testid="viewport" onChange={e=>{
              const v=Number(e.target.value)
              if(v!==viewport && confirm('切换视口将重新开始本局，是否继续？')){
                size(v)
                launch(item)
              }
            }}>
              {sizes.map(([x,y],i)=><option key={x} value={i}>{x} × {y}</option>)}
            </select>
          </label>
          <button className="icon" title="重置本局" data-testid="reset" aria-label="重置本局" onClick={()=>launch(item)}><RotateCcw/></button>
          <button className="icon" title={focus?'退出专注':'专注试玩'} aria-label={focus?'退出专注':'专注试玩'}
            onClick={()=>maximize(!focus)}>{focus?<Minimize/>:<Maximize/>}</button>
        </div>
      </div>
      <div className="stage">
        <div className="surface" ref={surface}>
          <div className="device" style={{width:w*scale,height:h*scale}}>
            {src&&<iframe title="游戏试玩" data-testid="player" src={src} ref={frameRef}
              key={session.id} width={w} height={h} style={{transform:'scale('+scale+')'}}/>}
          </div>
          {!ready && <div className="loading">
            {issue ? <><strong>{issue}</strong>
              <button className="outline" onClick={()=>location.reload()}>重新加载</button>
              <a href="#catalog" onClick={()=>maximize(false)}>返回目录</a>
            </>:<>正在准备场景…</>}
          </div>}
        </div>
      </div>
      <footer className="preview-foot">
        <span className={'live'+(ready?' on':'')}>{diagnose?'测试构建':source==='历史版本'?'兼容试玩':'玩家试玩'} · {item.key} · {source}</span>
        <span>模拟视口　{Math.round(scale*100)}%</span>
      </footer>
    </main>

    <aside className="review">
      <div className="review-title">
        <div className="revision">
          <strong className={'source source-'+item.group} data-testid="version-source">{source}</strong>
          {item.id} · 第 {item.revision} 修订
          <Status value={decisionLabel(item)}/>
        </div>
        <h2 data-testid="title">{item.title}</h2><p>{item.goal}</p>
      </div>
      <nav className="tabs">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map(id=>id==='inspect'&&!diagnose?null:
          <button key={id} data-testid={id} onClick={()=>show(id)} aria-pressed={id===tab}>{tabs[id]}</button>)}
      </nav>
      <div className="panel" key={item.key+tab+session.id}>
        {state.warning && <Notice>{state.warning}</Notice>}
        {item.status==='不可核验' && <Notice>仅保留原决定，当前不可核验。{item.blockers.join('、')}</Notice>}
        {item.errors.map((e,i)=><Notice key={i}>{e}</Notice>)}
        {tab==='overview'?<Overview item={item} state={state} report={()=>show('reports')} compare={()=>show('versions')}/>:
          tab==='reports'?<Reports item={item}/>:
            tab==='versions'?<Versions item={item} state={state} choose={launch}/>:
              ready?<Inspector frame={frameRef} levelKey={item.key}/>:<p>等待匹配的观测会话…</p>}
      </div>
      <footer className="actions">
        {item.readonly?<div className="locked">{item.status==='待验收'?'此版本只读':decisionLabel(item)+' · 决定已归档'}</div>:
          <>
            {item.blockers.length>0&&<details><summary>签收受阻 · {item.blockers.length} 项</summary>
              {item.blockers.map((b,i)=><p key={i}>{b}</p>)}
            </details>}
            <div>
              <button data-testid="return" className="outline" disabled={!ready} onClick={()=>{if(valid(item))decide({action:'退回',item})}}>
                <Undo2 size={16}/>退回修改
              </button>
              <button data-testid="sign" className="primary" disabled={!ready||!!item.blockers.length}
                onClick={()=>{if(valid(item))decide({action:'签收',item})}}>
                <Check size={17}/>{state.mode==='演练'?'演练签收':'确认签收'}
              </button>
            </div>
          </>}
      </footer>
    </aside>

    {intent && <DecisionForm item={intent.item} state={state} viewport={w+'x'+h}
      action={intent.action} cancel={()=>decide(undefined)} valid={()=>valid(intent.item)}
      saved={fresh=>{update(fresh);decide(undefined);show('overview');announce('已保存'+fresh.mode+'记录')}}/>}
    {modal==='share' && <Modal title="分享试玩链接" close={()=>open('')}>
      {warning?<><Notice>{warning}</Notice>
        {!state.canShare&&<p>请让部署人员在可信局域网内，以本机局域网 IPv4 地址配置 <code>--share-ip</code> 后重启服务。另一台设备只可访问独立试玩站点，本机试玩不受影响。</p>}
      </>:<>
        <p>无法写入剪贴板，请手动复制 {item.key} 的试玩地址</p>
        <input aria-label="试玩链接" value={link} readOnly onFocus={e=>e.target.select()}/>
      </>}
    </Modal>}
    {modal==='rehearse' && <Modal title="演练模式" close={()=>open('')}>
      {item.submission?<p>本轮只展示已审范围，签收需要完整集成复测及独立回执。演练决定不计入正式验收。导入新运行或重出报告会另开待验批，原决定仍可导出。</p>:<>
      <p>当前使用独立演练库，签收按样例证据检查。自检和复验栏仍显示实际结果，演练决定不计入正式验收。</p>
      {pair?<p>先在第 {pair.baseline} 修订演练退回，再切回验收候选第 {pair.candidate} 修订，在「版本」对照差异并重新验收。生产目录保持原样。</p>:
        <p>没有完整配对的候选与历史版本，暂不能切换演练修订。</p>}
      <p>需要重新体验时可新建演练批次。在「验收」页展开「旧批次」可查看并导出原决定。</p>
      </>}
      {warning&&<Notice>{warning}</Notice>}
      <div className="modal-actions">
        {!item.submission&&<button className="outline" data-testid="fresh" disabled={switching} onClick={()=>rehearse(true)}>新一轮演练</button>}
        {next&&<button className="primary" data-testid="rehearse" disabled={switching} onClick={()=>rehearse(false)}>切换到第 {next} 修订</button>}
      </div>
    </Modal>}
    {modal==='help' && <Modal title="使用说明" close={()=>open('')}>
      <h3>选关与试玩</h3><p>选择封面进入游戏。「无解法提示试玩」单独打开玩家版，仅保留游戏内指令。返回本页后，在签收或退回表单中展开「试玩体验」填写手记。切换诊断和视口会重开本局。使用游戏内的暂停按钮冻结场景，按 Esc 退出专注试玩。</p>
      <h3>诊断与报告</h3><p>进入诊断模式检查物体、碰撞体及规则。报告按来源分组，人工意见仅绑定当前修订与批次。</p>
      <h3>分享与验收</h3><p>复制链接需先配置独立试玩站点。另一台设备仅能打开玩家试玩。验收候选仍需负责人核验并签收，体验稿仅供本机对照。</p>
      <p>分享站点当前{state.canShare?'已开启，另一台设备应连接同一局域网。':'未开启。启动时使用 --share-ip 指定局域网地址可开启，省略该选项并重启可关闭。'}</p>
      {pair && <p>点「演练模式」先在第 {pair.baseline} 修订退回，再切到第 {pair.candidate} 修订复测。「验收」页可查看并导出本版及旧批次意见。</p>}
    </Modal>}
    {toast&&<div role="status" className="toast">{toast}</div>}
  </div>
}

createRoot(document.getElementById('root')!).render(location.hash==='#batch-review'?<BatchDesk/>:location.hash==='#art-review'?<ArtDesk/>:<App/>)
