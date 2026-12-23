import {afterEach,describe,it,expect} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import cases from '../../tools/candidate-cases.json'
import {ctSummary} from './ct-export'
import {recordShortWindow} from './short-window'
import {diagnoseInput} from '../../tools/input-diagnosis'
import type {Trial} from '../../tools/replay-core'
import {trackDisplay} from './ct-display'
import {sha} from './manifest'
import type {Item,State} from '../shared/types'
import {Reports} from '../ui/evidence'

const roots:string[]=[]
afterEach(()=>{for(const root of roots.splice(0))rmSync(root,{recursive:true,force:true})})
function fixture(){
  const root=mkdtempSync(join(tmpdir(),'desk-track-'))
  roots.push(root)
  const path=join(root,'summary.json')
  const source={player:sha('player'),observe:sha('observe'),controlled:sha('controlled')}
  const entries:Item[]=Object.entries(cases).map(([key,ids],index)=>{
    const seed=[61501,61502,42][index]
    const input=(mode:string,name:string,n=seed)=>({name,mode,seed:n,result:'通过',detail:'',
      viewport:mode==='mouse'?'1280x720':'390x844'})
    const rows=['mouse','touch'].flatMap(mode=>[
      ...ids.map(id=>input(mode,'negative · '+id)),
      ...[1,2,3].map(i=>input(mode,'normal-'+i+' · solve',index===2?41+i:seed))])
    rows.push(input('touch','offset · solve'))
    return {id:key.split('@')[0],revision:6,key,group:'current',batch:'active',playable:true,readonly:false,
      title:key,goal:'',seed,contentHash:sha(key),playerHash:source.player,coverHash:sha('cover'),
      observeHash:source.observe,summary:'',errors:[],blockers:[],status:'待验收',
      author:[{run:'suite-test',actual:rows.length,expected:rows.length,proof:sha('rt'),cases:rows,
        result:'通过',summary:'完整批次'}],independent:[],reviews:[],proof:sha('legacy')}
  })
  const rows=entries.flatMap(e=>e.author[0].cases!.flatMap(({name,mode,seed})=>{
    const [group,caseId]=name.split(' · ')
    return ['A','B','C'].map(variant=>({key:e.key,group,caseId,mode,seed,variant,
      proof:sha([e.key,name,mode,variant].join('/'))}))
  }))
  const contents=Object.fromEntries(entries.map(e=>[e.key,e.contentHash]))
  const data=ctSummary(source,sha('plan'),rows,contents,{logic:{expected:2,passed:2,failed:0,blocked:0,proof:sha('logic'),code:''}})
  const state:State={mode:'演练',canShare:true,siteHash:'site',entries}
  function pin(){
    const bytes=JSON.stringify(data)
    writeFileSync(path,bytes)
    return sha(bytes)
  }
  return {state,data,path,pin,display:()=>trackDisplay(entries,path,pin())}
}

describe('AT17 本机同版分项只读展示',()=>{
  it('保留受控原始结果及错误码',()=>{
    const row={key:'K',group:'negative',caseId:'idle',mode:'touch',seed:42,variant:'B',
      proof:sha('raw'),result:'失败',code:'E_HIT'}
    const data=ctSummary({player:'p',observe:'o',controlled:'c'},'h',[row],{K:'k'})
    expect(data.entries[0].rows[0]).toMatchObject({result:'失败',code:'E_HIT',pass:2})
  })
  it.each(['short','full','wrong-object','won','solution','missing','forged'])(
    'X18 保留原件，只有已证实的反例观察不足记技术受阻 %s',variant=>{
      const {state,display}=fixture()
      const report=state.entries[0].author[0]
      const c=report.cases![0]
      report.result='失败'
      c.result='失败'
      c.detail='E_TIMEOUT'
      const trial:Trial={id:'held-mug',kind:variant==='solution'?'solution':'author',steps:[],
        timeoutMs:1100,observeMs:100,expected:{settlements:0,raw:{},tolerance:0}}
      const data={actual:{kind:trial.kind,settlements:0,samples:[],observedSeed:c.seed,tick:1,
        firstInputError:variant==='wrong-object'?{reason:variant}:null},input:[],levelId:'L01',revision:6,
        caseId:trial.id,result:'失败',errorCode:'E_TIMEOUT',failures:['Error: E_TIMEOUT /observeMs'],
        expected:{...trial.expected,observeMs:100,timeoutMs:1100}}
      const trace={raw:{id:'L01',revision:6,received:0},seed:c.seed,tick:1,input:[],dispatch:[],
        frames:[0,1].map(tick=>({tick,objects:[{}],events:tick&&variant==='won'?1:0})),
        timeline:[{tick:0,start:0,end:variant==='full'||variant==='forged'?100:99}]}
      const diagnosis=diagnoseInput(trace,trial,{width:1280,height:720},data.failures[0])
      if(variant==='forged')diagnosis.window.complete=false
      const before=JSON.stringify(state)
      const raw=variant==='missing'?{}:{...trace,diagnosis}
      recordShortWindow(c,trial,data,Buffer.from(JSON.stringify(raw)))
      const result=display()(state).entries[0]
      expect(result.tracks!.ordinary).toMatchObject(variant==='short'?{blocked:1,failed:0}:{blocked:0,failed:1})
      expect(JSON.stringify(state)).toBe(before)
      expect(result.author[0].result).toBe('失败')
    })
  it('三关各自的 CT、实时普通与偏移分列，原批次与审批证据不变',()=>{
    const {state,display}=fixture()
    const before=structuredClone(state)
    const next=display()(state)
    expect(next.entries.map(({tracks:t})=>[t?.browser.passed,t?.ordinary.passed,t?.precise.passed]))
      .toEqual([[39,12,1],[45,14,1],[39,12,1]])
    expect(state).toEqual(before)
    expect(trackDisplay(state.entries)(state)).toBe(state)
    const html=renderToStaticMarkup(<Reports item={next.entries[2]}/>)
    for(const term of ['受控逻辑','受控拾取','实时普通','实时偏移','未提供','待验收',sha('controlled')])
      expect(html).toContain(term)
    expect(html).not.toContain('summary.json')
    expect(renderToStaticMarkup(<Reports item={state.entries[2]}/>)).not.toContain('受控拾取')
  })
  it('保留首错与证据并区分分项，缺失实时端、错换偏移时受控成绩不能补位',()=>{
    const {state,display,data}=fixture()
    const a=state.entries[0].author[0]
    a.result='失败'
    Object.assign(a.cases![0],{result:'失败',detail:'E_TIMEOUT',image:sha('screenshot')})
    state.entries[1].author=[]
    const mixed=state.entries[2].author[0].cases!
    mixed[mixed.length-1]=mixed[0]
    const blocked=data.entries[0].rows[0]
    Object.assign(blocked,{result:'阻塞',code:'E_TIMER'})
    const [first,missing,swapped]=display()(state).entries
    expect(first.tracks?.browser).toMatchObject({passed:38,blocked:1,proof:blocked.proof})
    expect(first.tracks?.ordinary).toMatchObject({failed:1,passed:11})
    const html=renderToStaticMarkup(<Reports item={first}/>)
    for(const value of ['E_TIMEOUT','E_TIMER','/api/evidence?ref='+sha('screenshot')])expect(html).toContain(value)
    expect(missing.tracks?.ordinary.passed).toBe(0)
    expect(swapped.tracks?.precise.passed).toBe(0)
  })
  it('拒绝无可信摘要与异版摘要，重开后不复用删除或被替换的记录',()=>{
    const {state,path,pin}=fixture()
    const digest=pin()
    expect(()=>trackDisplay(state.entries,path)).toThrow()
    expect(()=>trackDisplay(state.entries,undefined,digest)).toThrow()
    expect(()=>trackDisplay(state.entries,path,sha('other'))).toThrow()
    const show=trackDisplay(state.entries,path,digest)
    state.entries[0].group='history'
    expect(show(state).entries[0].tracks).toBeUndefined()
    writeFileSync(path,'{}')
    expect(show(state).entries[1].tracks).toBeUndefined()
    expect(show(state).entries[1].trackWarning).toContain('变化')
    rmSync(path)
    expect(show(state).entries[1].tracks).toBeUndefined()
  })
  it.each(['mode','player','observe','build','content','version','missing','duplicate','offset','seed','swap','proof','private','logic'])(
    '即使摘要同步变化也拦截 %s',what=>{
      const {display,data}=fixture()
      const first=data.entries[0],row=first.rows[0]
      switch(what){
        case 'mode':data.mode='rt';break
        case 'player':data.playerHash=sha('other');break
        case 'observe':data.observeHash=sha('other');break
        case 'build':data.buildHash=data.observeHash;break
        case 'content':first.contentHash=sha('other');break
        case 'version':first.key='L01@4';break
        case 'missing':first.rows.pop();break
        case 'duplicate':first.rows[1]={...row,proof:sha('new')};break
        case 'offset':first.rows.at(-1)!.group='normal-1';break
        case 'seed':data.entries[2].rows.at(-4)!.seed=1;break
        case 'swap':row.mode='touch';break
        case 'proof':row.proof=data.entries[2].rows[0].proof;break
        case 'private':Object.assign(row,{path:'secret'});break
        case 'logic':data.logic!.passed++;break
      }
      expect(display).toThrow()
    })
})
