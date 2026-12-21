import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Item, State, Decision } from '../shared/types'
import { reportLinks } from '../shared/reports'
import { Identity, Info } from './evidence'
import { Modal, Notice } from './common'
import { api, explain } from './runtime'
import { ExperienceFields, readExperience } from './experience'

type Props = {
  item:Item,state:State,viewport:string,action:Decision['action']
  cancel:()=>void,saved:(state:State)=>void,valid:()=>boolean
}

const fields = {
  steps:'复现步骤',expected:'预期表现',actual:'实际表现',
  evidence:'证据或缺失说明',owner:'修复责任人',retest:'重测范围'
} as const

const criteria=['目标理解','单指操作','反馈','视觉','难度']

export function formalReview(data:FormData) {
  const checks=data.getAll('checks').map(String)
  const style=String(data.get('style')??'').trim()
  const production=String(data.get('production')??'').trim()
  if(checks.length!==criteria.length || !criteria.every((name,i)=>checks[i]===name) || !style || !production)
    throw Error('请逐项核对 H01 体验标准，填写样板与偏离说明、工坊生产证据复查结论')
  return {checks,style,production}
}

export function DecisionForm({item,state,viewport,action,cancel,saved,valid}:Props){
  const [busy,waiting]=useState(false)
  const [error,fail]=useState('')
  const [dirty,mark]=useState(false)
  const signing=action==='签收'
  const formal=signing&&state.mode==='正式'
  const [verified,verify]=useState(!signing)
  const intent=useRef({body:'',requestId:''})
  const reports=reportLinks(item).map(({role,run})=>role+' · '+run)
  const preset={
    evidence:reports.join('、')||'本版尚无可用报告',
    owner:'关卡制作团队',
    retest:item.key+' 鼠标与触摸操作、通关及反例'
  }
  const seq=item.reviews.at(-1)?.seq??0
  useEffect(()=>{
    if(!dirty)return
    const prevent=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true}
    window.addEventListener('beforeunload',prevent)
    return ()=>window.removeEventListener('beforeunload',prevent)
  },[dirty])

  useEffect(()=>{
    if(!signing)return
    const ctrl=new AbortController()
    api<State>('state?verify='+encodeURIComponent(item.key),undefined,ctrl.signal).then(fresh=>{
      const record=fresh.entries.find(r=>r.key===item.key)
      if(fresh.mode!==state.mode || !record || record.batch!==item.batch || record.proof!==item.proof ||
        record.contentHash!==item.contentHash || record.playerHash!==item.playerHash ||
        record.group!=='current'||record.status!=='待验收'||record.blockers.length ||
        JSON.stringify([item.selfchecks,item.author,item.independent])!==JSON.stringify([record.selfchecks,record.author,record.independent]))
        throw Error('版本、意见或必验材料有变化，请关闭并刷新工作台后重新核对')
      verify(true)
    }).catch(err=>{if(!ctrl.signal.aborted)fail(explain(err))})
    return ()=>ctrl.abort()
  },[signing,item,state.mode])

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy || !verified)return
    if(!valid()) return fail('试玩版本已变化，请重新核对后操作')
    const data=new FormData(event.currentTarget)
    const value=(key:string)=>String(data.get(key)??'').trim()
    const required=signing?['operator','comment']:['operator','comment',...Object.keys(fields)]
    for(const name of required)if(!value(name)){
      const field=event.currentTarget.elements.namedItem(name)
      if(field instanceof HTMLElement)field.focus()
      fail('必填项不能只含空白字符')
      return
    }
    const body:Omit<Decision,'requestId'>={
      key:item.key,batch:item.batch,proof:item.proof,expectedSeq:seq,operator:value('operator'),comment:value('comment'),
      viewport,action,...(signing?{confirmed:true}:Object.fromEntries(Object.keys(fields).map(k=>[k,value(k)])))
    }
    try{
      if(formal)body.h01=formalReview(data)
      const experience=readExperience(data,item.key)
      if(experience)body.experience=experience
    }catch(err){fail(explain(err));return}
    const signature=JSON.stringify(body)
    if(intent.current.body!==signature)intent.current={body:signature,requestId:crypto.randomUUID()}
    waiting(true)
    fail('')
    try{
      saved(await api<State>('decision',{...body,requestId:intent.current.requestId}))
    }catch(err){fail(explain(err));waiting(false)}
  }

  function close(){
    if(!busy&&(!dirty||confirm('放弃未保存的意见？')))cancel()
  }

  return <Modal title={(signing?'确认签收':'退回修改')+' · '+item.key+' · '+state.mode} close={close}>
    <form onSubmit={submit} onChange={()=>mark(true)}>
      <div className="form-body">
        {state.mode==='演练' && <Notice>本次按演练样例检查，实际测试结论保持不变。仅写入演练库，不计入正式验收。</Notice>}
        <Info label="试玩视口">{viewport}</Info>
        <Info label="关联报告">{reports.join('、')||'暂无报告'}</Info>
        {signing?<><Identity item={item}/><Info label="签收日期">{new Date().toLocaleDateString('zh-CN')}</Info></>:
          <details><summary>送验批次与哈希</summary><Identity item={item}/></details>}
        <label>负责人<input name="operator" required maxLength={64} placeholder="填写姓名"/></label>
        <label>{signing?'签收意见':'退回原因'}<textarea name="comment" required maxLength={2000} rows={3}
          placeholder={signing?'记录目标理解、单指操作、反馈、视觉与难度评价':'说明需要修改的问题'}/></label>
        <ExperienceFields levelKey={item.key}/>
        {formal&&<>
          <fieldset className="h01">
            <legend>H01 · 本版体验逐项确认</legend>
            {criteria.map(name=><label key={name} className="checkbox">
              <input type="checkbox" required name="checks" value={name}/>{name}
            </label>)}
          </fieldset>
          <label>样板及偏离说明<textarea name="style" rows={2} required maxLength={2000}
            placeholder="记录对照的美术样板、修订及差异，无偏离也请注明"/></label>
          <label>工坊生产证据复查<textarea name="production" rows={2} required maxLength={2000}
            placeholder="列出复核的证据及复查结论"/></label>
        </>}
        {signing?<label className="checkbox">
          <input type="checkbox" required name="confirmed"/>我已试玩本版并核对相关证据，确认本次{state.mode}签收。
        </label>:(Object.keys(fields) as (keyof typeof fields)[]).map(k=>
          <label key={k}>{fields[k]}<textarea name={k} rows={k in preset?1:2} required maxLength={2000}
            defaultValue={k in preset?preset[k as keyof typeof preset]:''}/></label>)}
      </div>
      {error&&<Notice>{error}{dirty&&'　未提交的意见仍保留在本表单，关闭或刷新前请先复制。'}</Notice>}
      <footer className="modal-actions">
        <button type="button" className="outline" disabled={busy} onClick={close}>取消</button>
        <button type="submit" className="primary" data-testid="submit-decision" disabled={busy||!verified}>
          {busy?'保存中…':signing?'确认签收':'提交退回'}
        </button>
      </footer>
    </form>
  </Modal>
}
