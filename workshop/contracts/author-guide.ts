declare const __AUTHOR_KIT__:boolean
import {capabilities, ContractError} from './validate'
import level from './Level.schema.json'

type RecordOfCapability = ReturnType<typeof capabilities>[number]
const scene=level.properties.scene.properties
const key=(c:RecordOfCapability)=>c.id+'@'+c.version
const isScene=(c:RecordOfCapability)=>c.category==='scene'&&scene.template.enum.includes(key(c))
const command=(args:string)=>(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'node tools/level.mjs author ':'author ')+args
const framing='scene.camera 选投影。可选 scene.framing.profile 取景时须显式指定投影，正交 parallel@1 配 orthographic，弱透视 mild@1 或自然透视 natural@1 配 perspective。min、max 逐轴递增并包含镜头中心，另核操作范围和近远裁剪。省略 framing 沿用旧取景。'
const orbit='scene.orbit 填对象，省略时固定镜头。启用后在空白处拖动环绕，滚轮或双指缩放。与取景分开选择，同时设置 framing 时缩放区间须包含 1。转镜后重新取点，检查重开。'
const rotation='物体初始姿态看 objects[].rotation，刚体各轴能否转动看 physics.rotations 和 physics.lockRotation。判定姿态还要核对目标轴与角度容差。'
const art='scene.art 填 art@1 时须配套 layout.json，再组合并核对模型绑定。素材 ID 另查 author assets。'
type Guide = {terms:string[], note:string}
const guide:Record<string,Guide> = {}
function explain(ref:string, terms:string, note:string){
  guide[ref]={terms:terms.split(' '),note}
}

// Versioned language hints only. Never infer an installed component from a hint.
explain('drag@1','搬运 搬动 拿起 拖动 推提 推动 长按','gesture=pushLift 需要动态刚体、开放旋转与竖向平移、canPush 和 carryHeight。核对短移推动和长按提起。同一对象不能同时启用 drag 和 click。')
explain('box@1','积木 方块 盒子','外形与碰撞体分别声明。承重需另核对 stack@1 的单盒、等尺寸、重力及自由运动约束。')
explain('stack@1','堆叠 叠放 承重 搭建','动态等尺寸单盒、下向重力、固定地面、开放竖向平移。需处于 hold(all(...))，同标签同时检查有效、释放与静止。核对实际接触与支撑链。')
explain('row@1','对齐 排齐 成排 横排','沿世界 X 排列，限制 Z 差与净距。至少两个有尺寸的动态对象，不允许 snap。辅助吸附另需竖直拖动及顶层保持条件。')
explain('click@1','开关 关灯 开灯 切换 轻点','单次点按可触发动作。action=toggle 可读 on，initial 仅用于 toggle。需另核对 compare@1 的状态检查、重置和实际画面同步。')
explain('compare@1','状态检查 属性比较','property=on 要求同目标 click@1 的 action=toggle。布尔值只允许相等或不等。')
explain('wander@1','游走 巡游 随机移动 末速','要求运动学刚体。lastSpeed 需要同对象 click@1 的 action=eliminate，从多个可消灭目标减至最后一个才生效。')
explain('countInZone@1','区域 检测区 标签计数 入区','区域相交按标签及对象 ID 去重。须验证部分相交、错区、重叠多区、移出回退和业务归属，不能由相交直接认定正确投放。')
explain('allReleased@1','释放 放手 松开','只检查标签成员是否已松手。另验目标有效性、位置及稳定性。')
explain('targetsValid@1','有效目标 越界检测','核实同一组初始目标持续有效。')
explain('still@1','静止 稳定','检查线速度与角速度。持续性需另用 hold@1。')
explain('hold@1','保持 持续 计时','核对中断清零及实际连续时间。')
explain('studio@1','取景 相机 镜头',framing+'省略 scene.orbit 时保持固定视角。')
explain('railway@1','取景 相机 镜头','依赖 studio@1，实际场景以 scene.template 为准。'+framing+'省略 scene.orbit 时保持固定视角。')
explain('orbit@1','旋转视角 旋转场景 缩放',orbit)
explain('impact@1','音效 撞击 碰撞声','由 objects[].physics.material 关联，按材质和法向速度验证并核对持续接触去重。不能填入 onWin，结算用 showSuccess。')
explain('snap@1','吸附 归位','需要同对象的 drag@1。核对半径、垂直容差和碰撞。')

// Search for concepts, never map a particular prompt to a level or solution.
const groups=[
  {words:['分类','分拣','归类','投放'], refs:['countInZone@1','targetsValid@1','allReleased@1']},
  {words:['堆叠','积木','承重','叠放'],refs:['box@1','stack@1']},
  {words:['开关','关灯','开灯','切换'],refs:['click@1','compare@1']}
]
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

// Only literal values accepted by this Level schema get a field correction.
// An unrecognised spelling or major must never resolve through a synonym.
function referenceProblem(rows:RecordOfCapability[],ref:string,category?:string){
  const profile=scene.framing.properties.profile.enum.includes(ref)
  if(profile||ref===scene.art.const){
    const parents=rows.filter(c=>isScene(c)&&Object.hasOwn(c.parameters,profile?'framing':'art')).map(key)
    const detail=profile?'scene.framing.profile 填 '+ref+'，须显式指定 scene.camera 为 '+
      (ref==='parallel@1'?'orthographic':'perspective')+'，并填写包含镜头中心的 min 和 max。':art
    return '这是字段值，不能作为能力写入 refs。'+detail+
      (parents.length?'父场景按 scene.template 选择 '+parents.join(' 或 ')+'。请查 '+command('search scene '+(profile?'取景':'art')):'没有已装配的父场景。')
  }
  const available=rows.filter(c=>c.id===ref.split('@')[0])
  const exact=available.find(c=>key(c)===ref)
  const reason=exact?'类别不匹配':available.length?'主版本不匹配':'未装配，ID 区分大小写'
  const first=exact??available[0]
  return (category&&category!=='*'&&!rows.some(c=>c.category===category)?'未知类别。':'')+reason+
    '。可查版本 '+(available.map(c=>c.category+' '+key(c)).join('、')||'无')+'。请查 '+
    command(first?'search '+first.category+' '+key(first):'list')
}

function lookup(rows:RecordOfCapability[],category:string,word:string){
  const found=rows.filter(c=>category==='*'||c.category===category)
    .map(entry=>({entry,via:match(entry,word)})).filter(row=>row.via.length)
  if(!found.length&&word.includes('@'))
    throw new ContractError('Capability','/id','E_CAPABILITY',category+' '+word+' '+referenceProblem(rows,word,category))
  return found
}

// Keep the legacy list API schema-valid. Rich results use a separate envelope.
export function findCapabilities(category='*',term=''){
  return lookup(capabilities(),category,term.trim()).map(row=>row.entry)
}

// The old list filter above stays unchanged. A search can also explain an
// ambiguous intent or suggest related, installed entries outside the filter.
type Topic={reason:string, aliases:string[], related:string[], fields:string[]}
function topicFor(rows:RecordOfCapability[],word:string):Topic|undefined{
  if(!word||word.includes('@'))return
  const text=word.toLowerCase().replace(/\s+/g,'')
  const scenes=rows.filter(isScene).map(key)
  const bodies=rows.filter(c=>c.category==='object'&&Object.hasOwn(c.parameters,'rotations')).map(key)
  const view=[...scenes,'orbit@1']
  if(text==='tap'||/^(?:用)?(?:鼠标|手指|单指|触屏|触摸屏|玩家)?(?:单击|点击|轻点|点按|点触|轻触|轻击|点选|点中|敲击|点)(?:一次|一下)?(?:目标|物体|物品|对象|方块|开关|按钮|切换|消除|消灭)?$/.test(text))
    return {reason:'核对单次点按的目标、动作和结果。画面中的物体可绑定行为，界面控件另核支持范围。',aliases:['click@1'],related:[],fields:[]}
  if(/^(?:(?:物体|模型|画面|桌面|场景|投影|透视|屏幕|图像)?(?:变形|扭曲|压扁|被压扁|拉伸|被拉伸|畸变|变扁)|比例失调)$/.test(text))
    return {reason:'这是待排查的现象。对照原图和碰撞图，分别检查模型 XYZ 三轴缩放和轴向、画布宽高比、相机投影与裁剪。不要改模型比例来补偿透视。',aliases:[],related:scenes,fields:[framing]}
  if(/^(?:广角(?:镜头)?|视场角|视野角|fov|焦距|调焦|变焦)$/.test(text))
    return {reason:'当前协议没有开放任意视场角 fov 或焦距。可比较现有投影和取景预设，再实测近远目标。',aliases:[],related:text==='变焦'?view:scenes,fields:text==='变焦'?[framing,orbit]:[framing]}
  if(/^(?:俯视|俯瞰|鸟瞰|顶视|正上方|垂直俯视|俯拍|俯视角|俯角|俯仰|俯仰角)(?:图|镜头|视角)?$/.test(text))
    return {reason:'先核对俯仰限制。scene.orbit 的 minPitch、maxPitch 均在 5°–89°，不支持 90° 垂直俯视。',aliases:[],related:view,fields:[orbit]}
  if(/^(?:转动|旋转|转向|旋转角度|角度|转一转)$/.test(text))
    return {reason:'请区分物体旋转与相机转镜。先确定要改变物体姿态，还是让玩家改变视角。',aliases:[],related:[...bodies,'angle@1',...view],fields:[rotation,orbit]}
  if(/^(?:(?:物体|物件|物品|模型|对象|刚体|方块)(?:的)?(?:转动|旋转|自转|姿态|朝向)|(?:转动|旋转)(?:物体|物件|物品|模型|对象|刚体|方块)|自转|姿态|朝向|physics\.rotations)$/.test(text))
    return {reason:'核对物体的物理旋转和姿态判定。',aliases:bodies,related:['angle@1'],fields:[rotation]}
  const viewAction=/^(?:可|自由|空白处)?(?:转动|旋转|转|环绕|拖动|拖拽|调整|改变|切换|缩放|拉近|拉远)(?:视角|相机|镜头|场景|画面)$/
  const viewProperty=/^(?:视角|相机|镜头|场景|画面)(?:可)?(?:转动|旋转|环绕|缩放|拉近|拉远|控制|调整|转向|角度)$/
  if(viewAction.test(text)||viewProperty.test(text)||/^(?:转镜(?:头)?|环绕|视角|缩放|放大|缩小|拉近|拉远|zoom|orbit|scene\.orbit|双指缩放|滚轮缩放)$/.test(text))
    return {reason:'玩家转镜查交互，初始投影与取景查场景。两项独立配置，启用一项不会自动开启另一项。',aliases:view,related:[],fields:[orbit,framing]}
  const projection=/^(?:正交|平行|透视|弱透视|自然透视|轻透视|轻微透视|近大远小|远小近大)(?:投影|镜头|视角|相机|效果)?$/
  if(projection.test(text)||/^(?:相机|镜头|取景|构图|取景框|视野|视野范围|投影|投影方式|摄像机|摄影机|固定(?:镜头|视角|相机)|(?:scene\.)?(?:camera|framing(?:\.profile)?)|orthographic|perspective|parallel|natural|mild)$/.test(text))
    return {reason:'在实际场景模板中核对投影和可选取景。未填写 scene.framing 时沿用旧取景。',aliases:scenes,related:[],fields:[framing]}
  if(/^(?:美术|模型布局|美术布局|scene\.art|art)$/.test(text))
    return {reason:'这是场景的美术配置。另查所需的素材与许可。',aliases:scenes,related:[],fields:[art]}
}

export function searchCapabilities(category='*',term=''){
  const rows=capabilities()
  const categories=[...new Set(rows.map(c=>c.category))]
  const valid=category==='*'||categories.includes(category)
  const word=term.trim()
  const found=lookup(rows,category,word)
  const topic=valid?topicFor(rows,word):undefined
  const selected=new Set(found.map(({entry})=>key(entry)))
  const related=[]
  for(const entry of rows){
    const ref=key(entry)
    if(!valid||!word||word.includes('@')||selected.has(ref))continue
    const alias=topic?.aliases.includes(ref)
    const allowed=category==='*'||category===entry.category
    if(allowed&&alias){
      found.push({entry,via:['alias.'+word]})
      continue
    }
    const outside=allowed?[]:match(entry,word)
    if(alias||topic?.related.includes(ref)||!topic&&outside.length){
      related.push({ref,category:entry.category,via:outside.length?outside:['related.'+word],
        reason:topic?.reason??'其他类别中的匹配项',inspect:'author inspect '+ref})
    }
  }
  const results=found.map(({entry,via})=>({
    ...entry, ref:key(entry),via,
    installation:'已装配', status:'需验证',
    constraints:hint(entry)?.note??'先核对参数、依赖与同对象冲突，再验证目标实测状态。',
    inspect:'author inspect '+key(entry)
  }))
  const list=command(valid&&category!=='*'?'list '+category:'list')
  const sample=/^[\p{L}\p{N}_.@-]+$/u.test(word||category)?word||category:'取景'
  const first=results[0]??related[0]
  let reason=topic?.reason??'命中字段见 via，使用限制见 constraints。'
  let next=first?'请查 '+command('inspect '+first.ref)+'，核对依赖、冲突和实际配置。':
    '按类别列举 '+list+'，或换关键词。仍无依据时记录需求、查过的词与替代方案，向维护者反馈缺口。'
  if(!valid){
    reason=word?'未知类别，请核对 categories。':'未识别类别，可能漏写了类别参数。'
    next='按类别查询或用星号查全部类别，例如 '+command('search "*" '+sample)+'。类别见 '+list
  }else if(!word){
    reason='未提供有效关键词，保留无过滤列表。via 为 category 表示列举，不能据此认定命中。'
    next='列举用 '+list+'。按词查找请同时给出类别和关键词，例如 '+command('search scene 取景')
  }else if(!results.length&&categories.includes(word)){
    reason='关键词是类别名，可直接列举该类别。'
    next=command('list '+word)
  }else if(!results.length&&(!topic||!topic.fields.length)){
    reason=related.length?'当前类别没有匹配，其他类别有相关入口。':'可换用其他关键词或按类别列举。'
    if(related.length)next='请按正确类别查询 '+command('search '+related[0].category+' '+related[0].ref)
  }else if(topic&&first){
    const refs=[...new Set([...results,...related].map(r=>r.ref))]
    const camera=refs.filter(r=>r==='orbit@1'||scene.template.enum.includes(r))
    if(camera.length)next='请查 '+command('inspect '+camera.join(' '))+'。按实际 scene.template 核对场景。'
    if(topic.fields.includes(rotation))next='查物体用 '+command('search object 物体旋转')+'，查姿态判定用 '+command('search rule angle')+
      (topic.fields.includes(orbit)?'，查镜头用 '+command('search "*" 转镜'):'')
  }
  if(!results.length)reason='“缺失”只表示本次检索未命中。'+reason
  return {category,term,results,categories,
    check:'author refs 检查完整 Level，再执行双输入自检。组合候选需要核对实际状态和反馈。',
    ...(!results.length&&{status:'缺失'}),reason,related,fieldHints:topic?.fields??[],next}
}

// Same-object descriptor closure. Level validation remains authoritative for
// field-dependent rules, the target set and interactions across objects.
export function inspectCombination(refs:string[], declarations: string[]=[]){
  const rows=capabilities()
  const entries=new Map(rows.map(c=>[key(c),c]))
  const selected=new Set<string>(),issues=new Set<string>()
  function visit(ref:string){
    if(selected.has(ref))return
    const entry=entries.get(ref)
    if(!entry){
      const field=scene.framing.properties.profile.enum.includes(ref)||ref===scene.art.const
      const prefix=field?'':declarations.includes(ref)?'仅登记 ':'缺失 '
      issues.add('E_CAPABILITY '+prefix+ref+'。'+referenceProblem(rows,ref))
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
    next:'同对象检查才合并行为。依赖清单不自动补全配置。请用 author refs 检验实际引用与跨字段前提。'}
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
    if(!Array.isArray(v))throw new ContractError('Capability',at,'E_DESIGN','需要说明列表')
    for(const [i,s] of v.entries())if(!text(s))throw new ContractError('Capability',at+'/'+i,'E_DESIGN','需要非空说明')
  }
  fields(value,['task','key','catalog','challenge','controls','recovery','observation'],'')
  strings(value.questions,'/questions')
  if(!Array.isArray(value.goals)||!value.goals.length)
    throw new ContractError('Capability','/goals','E_DESIGN','至少一项目标')
  const issues=[...value.questions]
  for(const field of ['budget','permission']){
    if(value[field]!==undefined&&typeof value[field]!=='string')
      throw new ContractError('Capability','/'+field,'E_DESIGN','需要文字声明')
  }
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
    for(const [j,ref] of refs.entries())for(const issue of inspectCombination([ref]).issues)
      issues.push(id+' '+at+'/refs/'+j+' '+issue+'。选型理由写入本目标的 basis。')
    return {id,scope,refs}
  })
  const advice=category==='C'?'停止并报告核心变更':category==='B'?(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'记录能力缺口，向维护者反馈':'提交基座组另审通用扩展'):
    issues.length?'先澄清或补证':(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'可开始数据制关，交付前完成画面检查和双端自测':'纯数据候选，仍需集成者核定')
  return {task:value.task,key:value.key,catalog:value.catalog,goals,
    proposal:category==='A'&&issues.length?'待核定':category,issues,
    advice:advice+'。仅核对设计声明与能力引用，实际预算、许可、画面和操作仍须另验。'}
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
