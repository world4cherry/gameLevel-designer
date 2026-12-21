import { renderToStaticMarkup } from 'react-dom/server'
import { describe,it,expect,vi } from 'vitest'
import type { State,Item,Review,Report } from '../shared/types'
import { Catalog, sourceLabel, decisionLabel } from './common'
import { Reports,Overview,Versions } from './evidence'
import { DecisionForm,formalReview } from './decision'
import { ExperienceRecord,readExperience } from './experience'
import { opinionFields } from '../shared/types'
import { roleResults } from '../shared/reports'
import { initialItem,shareLink } from './runtime'

const entry:Item={
  id:'L01',revision:4,key:'L01@4',group:'current',batch:'active',playable:true,readonly:false,
  title:'整理书桌',goal:'书归同色框',seed:61501,contentHash:'book',playerHash:'player',
  coverHash:'',observeHash:'diagnose',summary:'旋转视角',errors:[],blockers:[],
  status:'待验收',author:[],independent:[],reviews:[],proof:'sample'
}

const state:State={entries:[entry],siteHash:'candidate',mode:'演练',canShare:false}

describe('工作台版本和意见显示',()=>{
  const integrated:Report={run:'suite-a',expected:1,actual:1,result:'通过',summary:'成功'}
  const approved:Item={...entry,submission:{id:'a',source:'b',dataRef:'c',range:'d',matrix:'e',
    defaultKey:entry.key,observe:'f',runs:[]},author:[integrated],independent:[{...integrated}],qaRun:'qa-b'}
  it('负责人手记区分零次和未采集，时长建议不作门槛，八项意见独立记录',()=>{
    const data=new FormData()
    data.set('device','  ')
    expect(readExperience(data,entry.key)).toBeUndefined()
    data.set('undo','0')
    expect(readExperience(data,entry.key)).toMatchObject({undo:0,reset:null,opinions:{公平:null}})
    data.set('seconds','32.5')
    for(const topic of opinionFields)data.set(topic,'感受 '+topic)
    const x=readExperience(data,entry.key)!
    expect(x).toMatchObject({device:null,key:entry.key,operations:null,attempts:null,source:'负责人手记',seconds:32.5})
    const html=renderToStaticMarkup(<ExperienceRecord record={x}/>)
    expect(html).toContain('撤销次数</dt><dd>0')
    expect(html).toContain('重置次数</dt><dd>未知')
    expect(html).toContain('10–30 秒仅供观察')
    for(const topic of opinionFields)expect(html).toContain('感受 '+topic)
    for(const invalid of ['-1','0.5','Infinity','NaN','9007199254740992']){
      data.set('operations',invalid)
      expect(()=>readExperience(data,entry.key)).toThrow('操作数')
    }
  })
  it('试玩链接直达本版玩家包，报告重出展示原因、摘要和结论对照',()=>{
    const item={...approved,author:[{...integrated,reportHash:'new-hash',reissue:{
      folder:'audit-a',reason:'补全排版',originalResult:'通过',originalHash:'old-hash'}}]}
    const page=renderToStaticMarkup(<Overview item={item} state={state} report={()=>{}}/>)
    expect(page).toContain('href="/?id=L01&amp;v=4&amp;nav=1"')
    expect(page).toContain('无解法提示试玩')
    expect(page).toContain('本批次单独验收')
    const reports=renderToStaticMarkup(<Reports item={item}/>)
    for(const text of ['补全排版','old-hash','new-hash','通过 → 通过','人工意见'])expect(reports).toContain(text)
  })
  it('受限目录按指定退回事件成对展示，历史角色缺失时明确标识',()=>{
    const parent={key:'L01@3',hash:'delivery-3',batch:'old',event:'event-3',approval:'before',instruction:'请复核'}
    const old:Review={...entry,key:parent.key,mode:'演练',action:'退回',operator:'甲',seq:1,requestId:parent.event,
      expectedSeq:0,comment:'原文 <请复核>',reports:[],time:'2026-01-02T00:00:00Z',viewport:'390x844',batch:parent.batch,
      submission:{...approved.submission!,id:parent.approval,delivery:parent.hash}}
    const item:Item={...approved,selfchecks:[integrated],independent:[{...integrated,result:'阻塞'}],
      comparison:{...entry,key:parent.key,id:parent.approval,reviews:[old],siteHash:'old-site'},
      submission:{...approved.submission!,delivery:'new',handoff:{proof:'p',taskHash:'t',proposalHash:'proposal',
        attempt:'full-1',parent,changes:'重写提示',
        order:{schemaVersion:1,items:[{id:'a',kind:'gameplay',symptom:'目标不明',seed:1,cases:['mouse/solution/solve'],
          expected:'容易辨认',actual:'未辨认',evidence:'公开图',files:['level.json'],paths:['/scene/task']}]},
        repair:{schemaVersion:1,taskHash:'t',local:{attempt:'local-1',sha256:'hash',path:'file',cases:[]},
          items:[{id:'a',status:'deferred',reproduction:'复现',cause:'说明缺失',confidence:'多次发现',files:[],
            change:'待处理',handoff:'请负责人裁定',verification:'双输入复验',difficulty:null}]}}}}
    expect(roleResults(item)).toEqual({selfcheck:'通过',integration:'通过',independent:'阻塞'})
    const render=()=>renderToStaticMarkup(<Versions item={item} state={{...state,entries:[item]}} choose={()=>{}}/>)
    const html=render()
    for(const text of ['L01@3 → L01@4','作者自检','集成复测','独立复验','人工意见','未知','重写提示',
      '原文 &lt;请复核&gt;','待负责人裁定','目标不明','说明缺失','双输入复验','full-1','local-1','event-3','export-previous'])
      expect(html).toContain(text)
    item.comparison!.reviews=[]
    expect(render()).toContain('无法核验指定的退回事件')
  })
  it('已审报告缺少自检时显示未提供，旧模式仍为未测',()=>{
    expect(renderToStaticMarkup(<Reports item={approved}/>)).toContain('>未提供</span>')
    expect(renderToStaticMarkup(<Reports item={entry}/>)).toContain('>未测</span>')
  })
  it('报告展示独立执行号，决定表单同时关联自检、集成、独立运行',()=>{
    const item={...approved,selfchecks:[{...integrated,run:'self-c'}]}
    expect(renderToStaticMarkup(<Reports item={item}/>)).toContain('qa-b')
    const html=renderToStaticMarkup(<DecisionForm item={item} state={state} action="退回"
      viewport="390x844" valid={()=>true} saved={()=>{}} cancel={()=>{}}/>)
    expect(html).toContain('作者自检 · self-c、集成复测 · suite-a、独立复验 · qa-b')
  })
  it('按送验清单识别候选，优先对照最近历史版本而非较新的体验稿',()=>{
    const current:Item={...entry,key:'L01@6',revision:6}
    const previous:Item={...entry,group:'history',readonly:true}
    const draft:Item={...entry,key:'L01@5',revision:5,group:'draft',readonly:true}
    const rehearsal={candidate:6,baseline:4,selected:6}
    const entries=[draft,previous,current]
    expect(initialItem(entries,'')).toBe(current)
    expect(entries.map(i=>sourceLabel(i,rehearsal))).toEqual(['体验稿','历史版本','验收候选'])
    expect(entries.map(decisionLabel)).toEqual(['只读','只读','待验收'])
    const html=renderToStaticMarkup(<Versions item={current} state={{...state,entries,rehearsal}} choose={()=>{}}/>)
    expect(html).toContain('L01@4 → L01@6')
    const swapped={...rehearsal,selected:4}
    expect(sourceLabel({...previous,group:'current'},swapped)).toBe('演练旧版')
    expect(sourceLabel({...current,group:'history'},swapped)).toBe('验收候选')
  })
  it('演练签收明确标识，正式决定单列',()=>{
    const signed:Review={
      ...entry,mode:'演练',action:'签收',operator:'负责人',seq:1,requestId:'signed',
      expectedSeq:0,comment:'已核对',reports:[],time:'2026-01-02T00:00:00Z',viewport:'390x844'
    }
    expect(decisionLabel({...entry,status:'已签收',reviews:[signed]})).toBe('演练已签收')
    expect(decisionLabel({...entry,status:'已签收',reviews:[{...signed,mode:'正式'}]})).toBe('已签收')
  })
  it('未登记、空键和重复版本参数不可回退至默认版',()=>{
    expect(initialItem([entry],'')).toBe(entry)
    expect(initialItem([entry],'?key=L01%404')).toBe(entry)
    for(const search of ['?key=L01%4099','?key=L01%406','?key=','?key=L01%404&key=L01%403'])
      expect(initialItem([entry],search)).toBeUndefined()
  })
  it('分享提交本版批次与证明，不携带人工意见',async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({url:'example'}))
    vi.stubGlobal('fetch',fetch)
    try{
      await expect(shareLink(entry)).resolves.toEqual({url:'example'})
      expect(fetch.mock.calls[0][0]).toBe('/api/share')
      expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({key:'L01@4',proof:'sample',batch:'active'})
    }finally{vi.unstubAllGlobals()}
  })
  it('不可核验的候选仍显示原状态，并可按状态筛选',()=>{
    const html=renderToStaticMarkup(<Catalog group="current" items={[{...entry,status:'不可核验',errors:['证据异常']}]}
      selected={entry.key} setGroup={()=>{}} choose={()=>{}}/>)
    expect(html).toContain('<option>不可核验</option>')
    expect(html).toContain('>不可核验</span>')
  })
  it('仅正式签收要求 H01 逐项确认，演练与退回不增加该要求',()=>{
    function form(mode:State['mode'],action:Review['action']){
      return renderToStaticMarkup(<DecisionForm state={{...state,mode}} item={entry} action={action}
        viewport="390x844" valid={()=>true} saved={()=>{}} cancel={()=>{}}/>)
    }
    const html=form('正式','签收')
    expect(html.match(/name="checks"/g)).toHaveLength(5)
    expect(html).toContain('name="style"')
    expect(html).toContain('name="production"')
    expect(form('演练','签收')).not.toContain('name="checks"')
    expect(form('正式','退回')).not.toContain('name="checks"')
  })
  it('拒绝缺项、重复项目或空白复查结论，旧版 H01 内容可读',()=>{
    const data=new FormData()
    const checks=['目标理解','单指操作','反馈','视觉','难度']
    for(const name of checks.slice(0,-1))data.append('checks',name)
    data.set('style','样板一致')
    data.set('production','复查通过')
    expect(()=>formalReview(data)).toThrow()
    data.append('checks','视觉')
    expect(()=>formalReview(data)).toThrow()
    data.delete('checks')
    for(const name of checks)data.append('checks',name)
    const h01=formalReview(data)
    expect(h01.checks).toEqual(checks)
    for(const name of ['style','production']){
      data.set(name,'  ')
      expect(()=>formalReview(data)).toThrow()
      data.set(name,'核对完成')
    }
    const archived:Review={
      ...entry,mode:'正式',action:'签收',h01,operator:'负责人',seq:1,requestId:'signed',
      expectedSeq:0,comment:'已通过',reports:[],time:'2026-01-02T00:00:00Z',viewport:'390x844'
    }
    const html=renderToStaticMarkup(<Overview item={{...entry,archived:[archived]}} state={state} report={()=>{}}/>)
    expect(html).toContain('样板一致')
    expect(html).toContain('复查通过')
    expect(html).toContain(checks.join('、'))
  })
  it('当前组排除同关高修订草稿，缺封面不误用其他缩略图',()=>{
    const draft:Item={...entry,key:'L01@6',revision:6,group:'draft',coverHash:'draft'}
    const html=renderToStaticMarkup(<Catalog group="current" items={[draft, entry]} selected={entry.key}
      setGroup={()=>{}} choose={()=>{}}/>)
    expect(html).toContain('缺少本版封面')
    expect(html).toContain('level-L01@4')
    expect(html).not.toContain('level-L01@6')
    expect(html).not.toContain('/api/cover')
  })
  it('首败与最新自检通过并存，独立复验仍未测，人工决定仍待验收',()=>{
    const first:Report={run:'failed-run',summary:'种子不符',expected:3,actual:2,result:'失败'}
    const latest:Report={...first,run:'retry-run',summary:'核验通过',actual:3,result:'通过'}
    const item={...entry,author:[first,latest]}
    const html=renderToStaticMarkup(<Reports item={item}/>)
    expect(html.indexOf('retry-run')).toBeLessThan(html.indexOf('failed-run'))
    expect(html).toContain('种子不符')
    expect(html).toContain('尚无匹配本版的独立复验记录')
    const page=renderToStaticMarkup(<Overview item={item} state={state} report={()=>{}}/>)
    expect(page).toContain('待验收')
    expect(page).not.toContain('已签收')
  })
  it('旧批次可单独导出，特殊字符按文本呈现，不改变本批次',()=>{
    const archived:Review={
      key:entry.key,batch:'previous',seq:1,operator:'样例',comment:'<b>原样</b>',viewport:'390x844',
      expectedSeq:0,time:'2026-01-01T00:00:00Z',mode:'演练',playerHash:'old-player',contentHash:'book',
      action:'退回',requestId:'old-request',reports:[],proof:'previous'
    }
    const html=renderToStaticMarkup(<Overview item={{...entry,archived:[archived]}} state={state} report={()=>{}}/>)
    expect(html).toContain('旧批次 · 只读')
    expect(html).toContain('本版暂无人工意见')
    expect(html).toContain('export-previous')
    expect(html).toContain('&lt;b&gt;原样&lt;/b&gt;')
    expect(html).not.toContain('<b>原样</b>')
  })
})
