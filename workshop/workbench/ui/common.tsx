import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, ChevronDown, CircleDashed, ImageOff, Search, X } from 'lucide-react'
import type { Group, Item, Report, State } from '../shared/types'

export const groups:Record<Group,string>={
  current:'验收候选',history:'历史版本',draft:'体验稿',
  lab:'实验样例',gallery:'美术试关',interaction:'物理交互'
}

export function sourceLabel(item:Item,pair?:State['rehearsal']){
  if(pair && pair.selected!==pair.candidate){
    if(item.group==='current')return '演练旧版'
    if(item.group==='history'&&item.revision===pair.candidate)return groups.current
  }
  return groups[item.group]
}

export function decisionLabel(item:Item){
  if(item.status==='待验收'&&item.group!=='current')return '只读'
  if(item.status==='已签收'&&item.reviews.at(-1)?.mode==='演练')return '演练已签收'
  return item.status
}

export function result(data:Report[],empty:'未测'|'未提供'='未测'){ return data.at(-1)?.result ?? empty }

export function Status({value}:{value:string}){
  const tone= value==='演练已签收'?'blue':['通过','已签收'].includes(value)?'green':
    ['失败','已退回','不可核验'].includes(value)?'red':
      ['待验收','阻塞'].includes(value)?'gold':'gray'
  return <span className={'status '+tone}>{value}</span>
}

export function Notice({children}:{children:ReactNode}){
  return <div className="notice" role="alert"><AlertCircle size={16}/><div>{children}</div></div>
}

export function Modal({title,children,close}:{title:string,children:ReactNode,close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=ref.current!
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog className="modal" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
    <div className="modal-heading"><h2>{title}</h2><button className="icon" aria-label="关闭" onClick={close}><X/></button></div>
    {children}
  </dialog>
}

function Cover({item}:{item:Item}){
  const [failed,setFailed]=useState(false)
  if(!item.coverHash || failed) return <div className="cover missing"><ImageOff size={16}/> 缺少本版封面，请补拍</div>
  return <img className="cover" alt={item.title+' 第 '+item.revision+' 修订封面'}
    src={'/api/cover?key='+encodeURIComponent(item.key)} onError={()=>setFailed(true)}/>
}

function Summary({title,reports}:{title:string,reports:Report[]}){
  const value=result(reports)
  const Icon=value==='通过'?CheckCircle2:value==='未测'?CircleDashed:AlertCircle
  return <span data-value={value}><Icon size={13}/>{title} {value}</span>
}

export function Catalog({items,selected,choose,group,setGroup,pair}:{
  items:Item[],selected:string,choose:(item:Item)=>void,group:Group,setGroup:(value:Group)=>void,pair?:State['rehearsal']
}){
  const [search,filter]=useState('')
  const [status,show]=useState('')
  const labels=pair&&pair.candidate!==pair.selected?{...groups,current:'演练旧版',history:'其他版本'}:groups
  const rows=items.filter(item=>item.group===group && (!status || (decisionLabel(item)==='只读'?'只读':item.status)===status) &&
    (item.key+' '+item.title).toLowerCase().includes(search.trim().toLowerCase()))
  return <aside className="catalog" id="catalog">
    <div className="catalog-title"><h2>关卡目录 <small>{rows.length}</small></h2>
      <label className="simple-select">{labels[group]} <ChevronDown size={14}/>
        <select aria-label="目录分组" value={group} onChange={e=>setGroup(e.target.value as Group)}>
          {Object.entries(labels).filter(([key])=>!items[0]?.submission||key==='current')
            .map(([key,name])=><option key={key} value={key}>{name}</option>)}
        </select>
      </label>
    </div>
    <div className="search">
      <Search size={16}/><input type="search" aria-label="搜索关卡" value={search} placeholder="关卡名称或 ID" onChange={e=>filter(e.target.value)}/>
      <label className="simple-select">{status||'全部'} <ChevronDown size={14}/>
        <select aria-label="验收状态筛选" value={status} onChange={e=>show(e.target.value)}>
          <option value="">全部</option><option>待验收</option><option>已退回</option><option>已签收</option><option>不可核验</option><option>只读</option>
        </select>
      </label>
    </div>
    <div className="cards">
      {rows.map(item=><button type="button" className="level" key={item.batch+'-'+item.key}
        aria-pressed={item.key===selected} data-testid={'level-'+item.key}
        onClick={()=>choose(item)}>
        <Cover key={item.coverHash} item={item}/>
        <span className="level-index">{item.id} · v{item.revision}　{sourceLabel(item,pair)}</span>
        <span className="level-title"><strong>{item.title}</strong><Status value={item.errors.length&&item.status!=='不可核验'?'异常':decisionLabel(item)}/></span>
        <span className="level-check"><Summary title={item.submission?'集成':'自检'} reports={item.author}/><Summary title="复验" reports={item.independent}/></span>
      </button>)}
      {!rows.length && <div className="empty">未找到符合条件的关卡
        <button className="text" onClick={()=>{show('');filter('');setGroup('current')}}>查看{labels.current}</button>
      </div>}
    </div>
  </aside>
}
