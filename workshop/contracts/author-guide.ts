declare const __AUTHOR_KIT__:boolean
import {capabilities, ContractError} from './validate'

type RecordOfCapability = ReturnType<typeof capabilities>[number]
type Guide = {terms:string[], note:string}
const guide:Record<string,Guide> = {}
function explain(ref:string, terms:string, note:string){
  guide[ref]={terms:terms.split(' '),note}
}

// Versioned language hints only. Never infer an installed component from a hint.
explain('drag@1','搬运 搬动 拿起 拖动 推提 推动 长按','gesture=pushLift 需要动态刚体、开放旋转与竖向平移、canPush 和 carryHeight。核对短移推动和长按提起。')
explain('box@1','积木 方块 盒子','外形与碰撞体分别声明。承重需另核对 stack@1 的单盒、等尺寸、重力及自由运动约束。')
explain('stack@1','堆叠 叠放 承重 搭建','动态等尺寸单盒、下向重力、固定地面、开放竖向平移。需处于 hold(all(...))，同标签同时检查有效、释放与静止。核对实际接触与支撑链。')
explain('row@1','对齐 排齐 成排 横排','沿世界 X 排列，限制 Z 差与净距。至少两个有尺寸的动态对象，不允许 snap。辅助吸附另需竖直拖动及顶层保持条件。')
explain('click@1','开关 关灯 开灯 切换 轻点','action=toggle 可读 on，initial 仅用于 toggle。需另核对 compare@1 的状态检查、重置和实际画面同步。')
explain('compare@1','状态检查 属性比较','property=on 要求同目标 click@1 的 action=toggle。布尔值只允许相等或不等。')
explain('wander@1','游走 巡游 随机移动 末速','要求运动学刚体。lastSpeed 需要同对象 click@1 的 action=eliminate，从多个可消灭目标减至最后一个才生效。')
explain('countInZone@1','区域 检测区 标签计数 入区','区域相交按标签及对象 ID 去重。须验证部分相交、错区、重叠多区、移出回退和业务归属，不能由相交直接认定正确投放。')
explain('allReleased@1','释放 放手 松开','只检查标签成员是否已松手。另验目标有效性、位置及稳定性。')
explain('targetsValid@1','有效目标 越界检测','核实同一组初始目标持续有效。')
explain('still@1','静止 稳定','检查线速度与角速度。持续性需另用 hold@1。')
explain('hold@1','保持 持续 计时','核对中断清零及实际连续时间。')
for(const ref of ['studio@1','railway@1']){
  explain(ref,'取景 相机 镜头','framing 需显式选择匹配的 camera。min 和 max 要包含镜头中心与正常操作范围。未设 orbit 时保持固定视角。实测远端目标和界面遮挡。')
}
explain('orbit@1','旋转视角 旋转场景 缩放','检查空白处起手、环绕后点选和重开关卡时的视角。')
explain('impact@1','音效 撞击 碰撞声','按材质和法向速度验证，另查持续接触去重。')
explain('snap@1','吸附 归位','需要同对象的 drag@1。核对半径、垂直容差和碰撞。')

// Search for concepts, never map a particular prompt to a level or solution.
const groups=[
  {words:['分类','分拣','归类','投放'], refs:['countInZone@1','targetsValid@1','allReleased@1']},
  {words:['堆叠','积木','承重','叠放'],refs:['box@1','stack@1']},
  {words:['开关','关灯','开灯','切换'],refs:['click@1','compare@1']}
]
const key=(c:RecordOfCapability)=>c.id+'@'+c.version
const hint=(c:RecordOfCapability)=>guide[key(c)]
function match(c:RecordOfCapability,word:string){
  if(!word)return ['category']
  if(word.includes('@'))return key(c)===word?['id@version']:[]
  const text=word.toLowerCase()
  const hits:string[]=[]
  function test(field:string,value:string){
    if(value.toLowerCase().includes(text))hits.push(field)
  }
  test('id',c.id)
  test('description',c.description)
  for(const alias of hint(c)?.terms??[])test('alias.'+alias,alias)
  for(const name of c.states)test('states.'+name,name)
  for(const name of c.events)test('events.'+name,name)
  for(const [name,p] of Object.entries(c.parameters)){
    test('parameters.'+name,name)
    test('parameters.'+name+'.range',p.range)
  }
  for(const {words,refs} of groups)if(refs.includes(key(c))){
    const concept=words.find(w=>word.endsWith(w))
    if(concept)hits.push('combination.'+concept)
  }
  return hits
}

function lookup(category:string,term:string){
  const rows=capabilities()
  const word=term.trim()
  const found=rows.filter(c=>category==='*'||c.category===category)
    .map(entry=>({entry,via:match(entry,word)})).filter(row=>row.via.length)
  if(!found.length&&word.includes('@')){
    const available=rows.filter(c=>c.id===word.split('@')[0]).map(c=>c.category+' '+key(c))
    throw new ContractError('Capability','/id','E_CAPABILITY',
      category+' '+word+' 未装配或类别不匹配。可查版本 '+(available.join('、')||'无')+'。请按类别查询当前可用 ID 和主版本')
  }
  return found
}

// Keep the legacy list API schema-valid. Rich results use a separate envelope.
export function findCapabilities(category='*',term=''){
  return lookup(category,term).map(row=>row.entry)
}

export function searchCapabilities(category='*',term=''){
  const found=lookup(category,term)
  const results=found.map(({entry,via})=>({
    ...entry, ref:key(entry),via,
    installation:'已装配', status:'需验证',
    constraints:hint(entry)?.note??'先核对参数、依赖与同对象冲突，再验证目标实测状态。',
    inspect:'author inspect '+key(entry)
  }))
  const categories=[...new Set(capabilities().map(c=>c.category))]
  return {category,term,results,categories,
    check:'author refs 检查完整 Level，再执行双输入自检。组合候选需要核对实际状态和反馈。',
    ...(!results.length&&{status:'缺失',next:
      (typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'先按类别 author list 列举，也可查相邻词（拖动、区域、状态检查、保持）。仍缺失时记录原需求、已试关键词与可行替代方案，向维护者反馈。':'先按类别 author list 列举，也可查相邻词（拖动、区域、状态检查、保持）。仍缺失时提交原需求与已试关键词给基座组复核。')})}
}

// Same-object descriptor closure. Level validation remains authoritative for
// field-dependent rules, the target set and interactions across objects.
export function inspectCombination(refs:string[], declarations: string[]=[]){
  const entries=new Map(capabilities().map(c=>[key(c),c]))
  const selected=new Set<string>(),issues=new Set<string>()
  function visit(ref:string){
    if(selected.has(ref))return
    const entry=entries.get(ref)
    if(!entry){
      const alternatives=[...entries.keys()].filter(k=>k.split('@')[0]===ref.split('@')[0])
      issues.add('E_CAPABILITY '+(declarations.includes(ref)?'仅登记':'缺失')+' '+ref+
        '。可查版本 '+(alternatives.join('、')||'无'))
      return
    }
    selected.add(ref)
    if(!entry.license||!entry.source)issues.add('E_LICENSE 缺授权信息 '+ref)
    for(const dep of entry.requires)visit(dep)
  }
  if(!refs.length)issues.add('E_REQUIRED 需给出 ID@主版本')
  for(const ref of refs)visit(ref)
  for(const ref of selected){
    const entry=entries.get(ref)!
    for(const conflict of entry.conflicts)if(selected.has(conflict))
      issues.add('E_CONFLICT '+[ref,conflict].sort().join(' 与 '))
  }
  return {refs,closure:[...selected],issues:[...issues],status:issues.size?'受限':'需验证',
    constraints:[...selected].flatMap(ref=>guide[ref]?[guide[ref].note]:[]),
    next:'依赖清单不自动补全配置。请用 author refs 检验实际引用与跨字段前提。'}
}

// A planning aid. Never issues tasks, authorizes a package or changes a Level.
export function assessDesign(value:unknown){
  const text=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
  function fields(o:unknown,keys:string[],at:string):asserts o is Record<string,unknown>{
    if(!o||typeof o!=='object'||Array.isArray(o))
      throw new ContractError('Capability',at,'E_DESIGN','需要设计记录')
    for(const k of keys)if(!text((o as Record<string,unknown>)[k]))
      throw new ContractError('Capability',at+'/'+k,'E_DESIGN','需要非空说明')
  }
  function strings(v:unknown,at:string):asserts v is string[]{
    if(!Array.isArray(v)||!v.every(text))throw new ContractError('Capability',at,'E_DESIGN','需要说明列表')
  }
  fields(value,['task','key','catalog','challenge','controls','recovery','observation'],'')
  strings(value.questions,'/questions')
  if(!Array.isArray(value.goals)||!value.goals.length)
    throw new ContractError('Capability','/goals','E_DESIGN','至少一项目标')
  const issues=[...value.questions]
  if(value.budget!=='within')issues.push('预算需核定')
  if(value.permission!=='verified')issues.push('权限需核定')
  const seen=new Set<string>()
  let category='A'
  const goals=value.goals.map((goal:unknown,i:number)=>{
    const at='/goals/'+i
    fields(goal,['id','requirement','scope','basis','positive','negative','measure','feedback'],at)
    const {id,scope,refs}=goal
    if(!text(id)||seen.has(id))throw new ContractError('Capability',at+'/id','E_DESIGN','编号重复')
    seen.add(id)
    strings(refs,at+'/refs')
    if(scope==='core')category='C'
    else if(scope==='extension'){if(category!=='C')category='B'}
    else if(scope!=='data')throw new ContractError('Capability',at+'/scope','E_DESIGN','data | extension | core')
    if(!refs.length&&scope==='data')issues.push(id+' 缺能力依据')
    // Objects in the same task may legally use conflicting gestures separately.
    for(const ref of refs)for(const issue of inspectCombination([ref]).issues)issues.push(id+' '+issue)
    return {id,scope,refs}
  })
  const advice=category==='C'?'停止并报告核心变更':category==='B'?(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'记录能力缺口，向维护者反馈':'提交基座组另审通用扩展'):
    issues.length?'先澄清或补证':(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'可开始数据制关，交付前完成画面检查和双端自测':'纯数据候选，仍需集成者核定')
  return {task:value.task,key:value.key,catalog:value.catalog,goals,
    proposal:category==='A'&&issues.length?'待核定':category,issues,advice}
}

type Asset={id:string,source:string,license:string,proof:string,bytes:number,size:number[],center:number[],
  units:string,suggestedCollider:string,tags:string[],roles:string[],sha256:string}

export function searchAssets(rows:Asset[],term:string){
  const text=term.trim().toLowerCase()
  const matches=rows.filter(a=>text&&[a.id,...a.tags,...a.roles].some(v=>v.toLowerCase().includes(text)))
  const authorized=matches.filter(a=>a.license==='CC0-1.0'&&a.source&&a.proof)
  return {term,matched:matches.length,restricted:matches.length-authorized.length,
    status:authorized.length?'需验证':matches.length?'受限':'缺失',
    axes:'glTF，Y 向上。size 和 center 按本地 XYZ，center 相对原点。应用缩放和枢轴后复测碰撞。',
    results:authorized.slice(0,12).map(({id,source,license,bytes,size,center,units,suggestedCollider,sha256})=>
      ({id,source,license,bytes,size,center,units,suggestedCollider,sha256})),
    next:'仅列前 12 件。按标签细查，再用 choose 核实预算与模型摘要。素材不提供行为。'}
}
