import { useEffect, useRef, useState, type RefObject } from 'react'
import { Box, Scan, Pause, Play, StepForward, Activity, AlertTriangle } from 'lucide-react'
import type { Level } from '../../engine/types'
import type { Detail } from '../../capabilities/rules'
import { command, connect, freshness, matches, nativeCollision, type Snapshot } from './monitor'
import { draw } from './overlay'
import './inspect.css'

type Props={frame:RefObject<HTMLIFrameElement|null>;levelKey:string}
type Controls='pause'|'resume'|'step'|'bodies'|'zones'

function useStream({frame,levelKey}:Props){
  const [data,update]=useState<{value:Snapshot;bodies:boolean;zones:boolean}>()
  const act=useRef<(id:Controls)=>void>(()=>{})
  useEffect(()=>{
    let alive=true, bodies=false, zones=false
    let source:ReturnType<typeof connect>, layer:HTMLCanvasElement|undefined
    let fresh=freshness()
    function clear(){
      layer?.remove()
      layer=undefined
      source=undefined
      update(undefined)
    }
    function sample(action?:Controls){
      if(!alive) return
      try{
        const current=connect(frame.current,levelKey)
        if(!current || document.hidden) return clear()
        if(source?.observe!==current.observe){
          clear()
          fresh=freshness()
          source=current
          // Ignore any delayed interaction meant for the previous observer.
          action=undefined
          bodies=zones=false
        }
        const {doc,observe}=current
        const native=nativeCollision(doc)
        if(action==='zones') zones=!zones
        else if(action==='bodies'){
          if(native) native.button.click()
          else bodies=!bodies
        }else if(action) command(doc,action)
        if(native) bodies=!native.layer.hidden
        const value=observe(-2)
        if(!matches(value,levelKey)) return clear()
        if(!fresh(value,performance.now())){
          layer?.remove()
          layer=undefined
          update(undefined)
          return
        }
        if(zones || (bodies && !native)){
          if(!layer){
            layer=doc.createElement('canvas')
            layer.id='inspection-overlay'
            layer.style.cssText='position:fixed;inset:0;pointer-events:none;filter:none'
            layer.setAttribute('aria-hidden','true')
            doc.body.append(layer)
          }
          draw(layer,value,zones,bodies && !native)
        }else {
          layer?.remove()
          layer=undefined
        }
        update({value,bodies,zones})
      }catch{ clear() }
    }
    act.current=sample
    sample()
    const timer=window.setInterval(sample,100)
    return ()=>{
      alive=false
      window.clearInterval(timer)
      layer?.remove()
      if(source?.doc===frame.current?.contentDocument && source){
        const native=nativeCollision(source.doc)
        if(native && !native.layer.hidden) native.button.click()
      }
    }
  },[frame,levelKey])
  return {data,run:(id:Controls)=>act.current(id)}
}

const fixed=(n:number)=>String(Number(n.toFixed(4)))
const coordinates=(values:number[])=>values.map(fixed).join(' · ')
const valueOf=(v:unknown):string=>{
  if(typeof v==='number') return fixed(v)
  if(typeof v==='boolean') return v?'是':'否'
  if(Array.isArray(v)) return v.length?v.map(valueOf).join('，'):'无'
  if(v && typeof v==='object') return Object.entries(v).filter(([,v])=>v!==undefined)
    .map(([k,v])=>k+' '+valueOf(v)).join(' · ')
  return String(v??'—')
}
const names:Record<Detail['type'],string>={
  all:'全部满足',any:'任一满足',not:'排除',hold:'连续保持',angle:'角度误差',at:'锚点距离',still:'静止',
  targetsValid:'目标有效',allReleased:'全部松开',row:'并排',countInZone:'区内数量',eliminated:'已消灭',
  predicate:'扩展规则',stack:'堆叠',compare:'比较',release:'松手',invalid:'无效对象'
}
function Rule({node,condition,choose}:{node:Detail;condition?:Level['winCondition'];choose:(id:string)=>void}){
  const unit=node.type==='hold'?' 步':node.type==='at'?' m':node.type==='angle'?'°':''
  const suffix=condition?.type==='angle'?' '+condition.axis.toUpperCase():condition?.type==='countInZone'?' '+condition.zone:''
  return <li className={node.ok?'is-ok':'is-pending'}>
    <div>{names[node.type]}{suffix} {node.target
      ? <button onClick={()=>choose(node.target!)}>{node.target}</button>
      : node.tag && <span>#{node.tag}</span>}</div>
    <small>{valueOf(node.actual)}{unit} / {valueOf(node.expected)}{unit}</small>
    {node.children && <ul>{node.children.map((child,i)=>{
      const branch=node.type==='release'?condition:condition && 'children' in condition?condition.children[i]
        :condition && 'child' in condition?condition.child:undefined
      return <Rule key={i} node={child} condition={branch} choose={choose}/>
    })}</ul>}
  </li>
}

function Properties({value,level,selected,choose,tag,filter}:{
  value:Snapshot;level?:Level;selected:string;choose:(id:string)=>void;tag:string;filter:(tag:string)=>void
}){
  const frame=value.frames.at(-1)!
  const tags=Array.from(new Set(level?.objects.flatMap(o=>o.tags??[])))
  const labels=(id:string)=>level?.objects.find(o=>o.id===id)?.tags??[]
  const objects=frame.objects.filter(o=>!tag || labels(o.id).includes(tag))
  const object=objects.find(o=>o.id===selected)??objects[0]
  if(!object) return <p>当前快照没有可检查的物体</p>
  const hit=value.input.at(-1), id=object.id
  const contacts=new Set<string>()
  for(const c of frame.contacts){
    if(c.from===id) contacts.add(c.to)
    if(c.to===id) contacts.add(c.from)
  }
  return <>
    <div className="ri-selects">
      <select aria-label="按标签筛选" value={tag} disabled={!tags.length} onChange={e=>filter(e.target.value)}>
        <option value="">全部标签</option>{tags.map(t=><option value={t} key={t}>#{t}</option>)}
      </select>
      <select aria-label="检查对象" value={id} onChange={e=>choose(e.target.value)}>
        {objects.map(o=><option key={o.id}>{o.id}</option>)}
      </select>
    </div>
    <dl>
      <dt>物理状态</dt><dd>{!object.present?'缺失':!object.alive?'已消灭':object.resetting?'复位中':object.enabled?'有效':'已禁用'}
        {' · '}{value.visible[id]?'中心可见':'中心不可见'}</dd>
      <dt>位置 m</dt><dd>{coordinates(object.position)}</dd>
      <dt>旋转 °</dt><dd>{coordinates(object.rotation)}</dd>
      <dt>线速度 m/s</dt><dd>{coordinates(object.velocity)}</dd>
      <dt>角速度 rad/s</dt><dd>{coordinates(object.angularVelocity)}</dd>
      <dt>投影 CSS px</dt><dd>{coordinates(value.screen[id])}</dd>
      <dt>抓持</dt><dd>{value.grab?.id===id||object.dragging?'是':'否'} · {value.gesture}</dd>
      <dt>接触对象</dt><dd>{[...contacts].join('、')||'无'}</dd>
      <dt>所在检测区</dt><dd>{object.zones.join('、')||'无'}</dd>
      <dt>最近输入命中</dt><dd>{hit?(hit.hitId??'空白')+' · '+hit.type:'暂无输入'}</dd>
    </dl>
    <small>世界坐标 X · Y · Z，投影从画布所在视口左上角起算</small>
    <details>
      <summary>碰撞体 · {object.colliders.length}</summary>
      {object.colliders.map((c,i)=><p key={i}>#{i+1}　{c.shape==='box'?'长方体':c.shape==='ball'?'球体':'圆柱体'}
        {!c.enabled && ' · 已禁用'}<br/>{coordinates(c.size)} m</p>)}
    </details>
  </>
}

export function Inspector(props:Props){
  const {levelKey}=props
  const {data,run}=useStream(props)
  const [level,setLevel]=useState<Level>()
  const [selected,select]=useState('')
  const [tag,filter]=useState('')
  const [page,setPage]=useState('物体属性')
  useEffect(()=>{
    const controller=new AbortController()
    setLevel(undefined)
    const [id,rev]=levelKey.split('@')
    fetch('/levels/'+encodeURIComponent(id)+'/'+encodeURIComponent(rev)+'/level.json',{signal:controller.signal})
      .then(res=>res.ok?res.json():null)
      .then((v:Level|null)=>{
        if(!controller.signal.aborted && v && v.id+'@'+v.revision===levelKey) setLevel(v)
      }).catch(()=>{})
    return ()=>controller.abort()
  },[levelKey])
  if(!data) return <div className="ri" role="status">诊断不可用或数据已过期。等待当前测试构建就绪…</div>
  const {value,bodies,zones}=data
  const current=value.frames.at(-1)!
  const blocker=value.diagnostics.blockers[0]
  const stats=value.diagnostics.performance
  const choose=(id:string)=>{
    if(tag && !level?.objects.find(o=>o.id===id)?.tags?.includes(tag)) filter('')
    select(id)
    setPage('物体属性')
  }
  const showing=value.presentation.active
  return <section className="ri" aria-label="实时检查" data-tick={value.tick}>
    <div className="ri-clock">
      <div className="ri-top"><Activity size={15}/>测试构建 · {value.paused?'暂停':showing?'结算':'实时'}
        <span>种子 {value.seed}</span></div>
      <div className="ri-metric"><b>{value.tick} 步</b>模拟 {fixed(value.tick*value.dt)} s</div>
    </div>
    <small>渲染 {value.rendered} 帧　帧间隔 P95 {stats.p95Ms==null?'采样中':fixed(stats.p95Ms)+' ms'}</small>
    <div className="ri-controls">
      <button disabled={showing&&!value.paused} onClick={()=>run(value.paused?'resume':'pause')}>
        {value.paused?<Play/>:<Pause/>}{value.paused?'继续':'暂停'}</button>
      <button disabled={!value.paused||showing} onClick={()=>run('step')}><StepForward/>单步</button>
      <button aria-pressed={bodies} onClick={()=>run('bodies')}><Box/>碰撞体</button>
      <button aria-pressed={zones} disabled={!current.sensors.length} onClick={()=>run('zones')}><Scan/>检测区</button>
    </div>
    {showing && <p>已进入结算演出，不能单步。演出位移不改变物理快照。</p>}
    {!level && <p>等待匹配的关卡元数据，标签和坐标轴暂不可用。</p>}
    {blocker && <div className="ri-block"><AlertTriangle size={16}/><div>{blocker.reason??'条件未满足'}
      <div>{(blocker.countedIds?.length?blocker.countedIds:blocker.ids).map(id=>
        <button key={id} onClick={()=>choose(id)}>{id}</button>)}</div></div></div>}
    <div className="ri-switch">{['物体属性','规则树','检测区'].map(text=>
      <button key={text} aria-pressed={page===text} onClick={()=>setPage(text)}>{text}</button>)}</div>
    {page==='物体属性' && <Properties {...{value,level,selected,choose,tag,filter}}/>}
    {page==='规则树' && (value.detail?<><small>当前值 / 目标值 · 绿色为满足</small>
      <ul><Rule node={value.detail} condition={level?.winCondition} choose={choose}/></ul></>:<p>等待下一物理步判定</p>)}
    {page==='检测区' && (current.sensors.length?current.sensors.map(s=><div key={s.id} className="ri-zone">
      <b>{s.id}</b> · {s.sensor && s.enabled?'启用':'禁用'}
      <p>中心 {coordinates(s.center)} m<br/>尺寸 {coordinates(s.size)} m</p>
      区内对象　{current.objects.filter(o=>o.zones.includes(s.id)).map(o=>
        <button key={o.id} onClick={()=>choose(o.id)}>{o.id}</button>)}
      {!current.objects.some(o=>o.zones.includes(s.id)) && '无'}
    </div>):<p>本关未配置检测区。</p>)}
  </section>
}
