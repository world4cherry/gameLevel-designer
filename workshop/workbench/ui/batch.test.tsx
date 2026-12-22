import { renderToStaticMarkup as render } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Batch, BatchItem, Change } from '../shared/batch-types'
import { Confirmation, Inspection, Queue, RecordList, Results, Summary, Versions, reviewReady } from './batch'

const row:BatchItem={
  index:1,key:'book@2',volume:1,bytes:1073741824,sha256:'packet',proof:'active-proof',
  history:[{status:'failed',phase:'environment',code:'E_FONT'},{status:'interrupted'},{status:'passed'}],
  graphics:true,environment:'软件渲染',issues:[],actions:['return','approve'],status:'passed',loss:false,
  objects:[{id:'duck',label:'玩具',status:'review',detail:'检查接地'}],
  cases:['mouse','touch'].map(mode=>({id:'solve',mode,kind:'solution',status:'passed',detail:'结算 1 次'})),
  images:['390x844','430x932','360x800','1280x720'].map(size=>({
    size,src:'/api/batch-image?id='+size,overlay:'/api/batch-image?overlay='+size
  })),
  axes:{technical:'passed',functional:'review',art:'pending',experience:'pending',device:'pending',release:'blocked'},
  decision:'pending',previous:{batch:'before',key:'book@1'},events:[]
}
const batch:Batch={id:'repair',title:'返修',version:'1.1',pin:'pin',status:'complete',
  canRun:false,canResume:false,canFeedback:true,rows:[row]}

describe('批量验收工作台',()=>{
  it('已通过的重试只计一关，暂停原因与缺证单列',()=>{
    const interrupted:BatchItem={...row,key:'book@3',index:2,loss:true,status:'interrupted',axes:{...row.axes,technical:'blocked'}}
    const paused={...batch,status:'paused',pause:'space',rows:[row,interrupted],canResume:true}
    const html=render(<Summary batch={paused} disabled={false} run={vi.fn()}/>)
    for(const s of ['技术通过　1 / 2','技术受阻　1','历史缺证　1','输出盘空间不足','batch-limit','batch-resume'])
      expect(html).toContain(s)
    expect(html).not.toContain('batch-run')
  })
  it('首败证据丢失后末次通过，汇总、展开与关卡徽章统一按技术受阻显示',()=>{
    const lost:BatchItem={...row,loss:true,actions:['return'],axes:{...row.axes,technical:'blocked'},
      history:[{status:'missing',phase:'check',code:'E_CHECK'},{status:'passed'}]}
    const current={...batch,status:'review',rows:[lost]}
    const summary=render(<Summary batch={current} disabled={false} run={vi.fn()}/>)
    for(const s of ['原始批验 · 待复核','技术通过　0 / 1','<b>技术</b>0 / 1','技术受阻　1','历史缺证　1'])
      expect(summary).toContain(s)
    const queue=render(<Queue batch={current} row={lost} select={vi.fn()}/>)
    expect(queue).toContain('status gold">受阻')
    expect(queue).not.toContain('status green')
    const detail=render(<Inspection row={lost} batch={current} batches={[current]} select={vi.fn()}
      disabled={false} review={vi.fn()}/>)
    expect(detail).toContain('原始批验 · 通过')
    expect(detail).toContain('复验不能补回旧记录')
  })
  it('已退回的环境故障关卡不再提示重跑，续验说明优先处理未执行项',()=>{
    const returned:BatchItem={...row,status:'failed',graphics:false,history:[row.history[0]],actions:['reopen'],
      axes:{...row.axes,technical:'blocked'},decision:'returned'}
    const next:BatchItem={...row,status:'pending',key:'book@3',history:[],axes:{...row.axes,technical:'pending'}}
    const current={...batch,status:'failed',canResume:true,rows:[returned,next]}
    const detail=render(<Inspection row={returned} batch={current} batches={[current]} select={vi.fn()}
      disabled={false} review={vi.fn()}/>)
    expect(detail).toContain('续验将跳过本关')
    expect(detail).not.toContain('继续复验')
    const summary=render(<Summary batch={current} disabled={false} run={vi.fn()}/>)
    expect(summary).toContain('未执行　1')
    expect(summary).toContain('未执行的关卡优先')
    expect(summary).toContain('跳过已退回和原始批验已通过')
  })
  it('功能复核要求授权、双端通过、图形与四尺寸叠图齐备',()=>{
    expect(reviewReady(row)).toBe(true)
    for(const patch of [{actions:[]},{status:'failed'},{graphics:false},{loss:true},{cases:[row.cases[0]]},
      {images:row.images.slice(1)},{images:row.images.map(()=>row.images[0])},
      {images:row.images.map(p=>({...p,overlay:undefined}))}]){
      expect(reviewReady({...row,...patch})).toBe(false)
    }
    expect(reviewReady({...row,cases:[...row.cases,{...row.cases[0],status:'failed'}]})).toBe(false)
  })
  it('六项状态分开，图片尚未加载时不可复核，历史首败与本次图形证据并存',()=>{
    const html=render(<Inspection batch={batch} batches={[batch]} row={row} disabled={false}
      select={vi.fn()} review={vi.fn()}/>)
    for(const s of ['技术','功能','美术','体验','真机','发布','软件渲染','E_FONT'])expect(html).toContain(s)
    expect(html.match(/<img /g)).toHaveLength(8)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="batch-approve"/)
    expect(html).toContain('batch-return')
    expect(render(<Results row={row} tab="objects"/>)).toContain('检查接地')
    const cases=render(<Results row={row} tab="cases"/>)
    for(const s of ['鼠标 · 正例','触摸 · 正例','结算 1 次'])expect(cases).toContain(s)
  })
  it('返修可回溯退回版本和另交版本，旧意见按原文显示',()=>{
    const old:BatchItem={...row,key:'book@1',previous:undefined,events:[
      {batch:'before',key:'book@1',seq:1,time:'2026-01-01',action:'return',note:'<旧意见>',proof:'old-proof'}
    ]}
    const before={...batch,id:'before',rows:[old]}
    const versions=(current:Batch)=>render(<Versions batch={current} row={current.rows[0]}
      batches={[before,batch]} select={vi.fn()}/>)
    const record=render(<RecordList row={old}/>)
    for(const s of ['&lt;旧意见&gt;','old-proof','E_FONT','中断','最近'])expect(record).toContain(s)
    expect(versions(batch)).toContain('before / book@1')
    expect(versions(before)).toContain('repair / book@2')
  })
  it('确认前不发送请求，退回和重开要求填写原因，执行时显示关数上限',()=>{
    const confirm=vi.fn()
    function modal(action:Change['action']){
      return render(<Confirmation mode="演练" change={{action,batch:'repair',token:'token',limit:1}}
        close={vi.fn()} confirm={confirm}/>)
    }
    for(const action of ['return','reopen'] as const){
      expect(modal(action)).toContain('batch-cancel')
      expect(modal(action)).toMatch(/<button[^>]*batch-confirm[^>]*disabled=""/)
    }
    expect(modal('approve')).toContain('仅记录功能结果')
    expect(modal('resume')).toContain('最多执行 1 关')
    expect(modal('resume')).toContain('跳过已退回和原始批验已通过')
    expect(confirm).not.toHaveBeenCalled()
  })
})
