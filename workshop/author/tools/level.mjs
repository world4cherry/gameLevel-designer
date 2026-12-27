import {existsSync,mkdirSync,mkdtempSync,readdirSync,writeFileSync,renameSync} from 'node:fs'
import {resolve,join,relative} from 'node:path'
import {spawnSync} from 'node:child_process'
import {root,hash,json,normal,folder,walk,verify} from './files.mjs'

const [op,...args]=process.argv.slice(2)
const say=value=>console.log(JSON.stringify(value,null,2))
const store=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag:'wx'})
const runtime=join(root,'runtime')
const commands=['draft','compose','layout','cover','check','usage','diagnose','verified','preview','export',
  'fit','visual','views','review-art','inputs']
const help=[
  'doctor [--static] | create <id> [seed] | revise <id>@<revision> | list',
  'environment [--static] | transfer create <id>@<revision> <out.json> | transfer verify|receive <file.json> <sha256>',
  'batch plan <plan.json> | batch run|resume|status|feedback <plan.json> <sha256> <out> [limit]  见 docs/TRANSFER.md',
  'capabilities [category] | assets <keyword> | choose <file.json>',
  'author list [category] [term] | author search <category|*> <term> （跨类别请写 author search "*" <term>）',
  'author inspect ID@major ... | author assets <keyword> | author refs <level.json> | author assess <design.json>',
  'validate <protocol> <file> [level.json]',
  commands.join(' | ')+'  <id>[@<revision>]  (preview 可另加端口)',
  'diagnose <id>@<revision> --review  查看历史失败、当前风险和缺测项，必须指定修订号',
  '三维选材与样板见 docs/VISUAL-QUALITY.md。输入意图及诊断见 docs/INTERACTION.md。',
  '省略修订时使用该项目最新版本。操作步骤见 docs/QUICKSTART.md。'
]
function expect(ok,detail=help.join('\n')){if(!ok)throw Error('E_ARGS '+detail)}
function identity(key){
  const match=/^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,95})(?:@([1-9]\d{0,9}))?$/.exec(key??'')
  expect(match&&!match[1].endsWith('.')&&!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(match[1])&&
    (!match[2]||Number(match[2])<=2147483647),'需要安全的关卡编号，如 my-game 或 my-game@1')
  return {id:match[1],revision:Number(match[2]||0)}
}
function revisions(work,id){
  const base=normal(join(work,'data','levels',id),true)
  return readdirSync(base).filter(n=>/^[1-9]\d{0,9}$/.test(n)).map(Number).sort((a,b)=>a-b)
}
function create(parent,id,seed){
  expect(Number.isSafeInteger(seed)&&seed>=0&&seed<=4294967295,'seed 应为 0 至 4294967295 的整数')
  expect(!readdirSync(parent).some(name=>name.toLowerCase()===id.toLowerCase()),'项目已存在，请用 revise 创建修订')
  const work=join(parent,id)
  mkdirSync(work)
  for(const name of ['selfcheck','evidence','data/models'])mkdirSync(join(work,name),{recursive:true})
  const dir=join(work,'data','levels',id,'1')
  mkdirSync(dir,{recursive:true})
  const base={schemaVersion:1,levelId:id,revision:1,seed}
  // Deliberately incomplete. The author supplies the mechanics, win condition and tests.
  store(join(dir,'level.json'),{schemaVersion:1,id,revision:1,seed,scene:{template:'studio@1',gravity:[0,-9.81,0]},objects:[],zones:[],winCondition:{},onWin:[]})
  store(join(dir,'solution.json'),{...base,timeoutMs:15000,steps:[]})
  store(join(dir,'acceptance.json'),{...base,cases:[]})
  return {key:id+'@1',path:relative(root,dir),next:'空白草稿。填写玩法、场景、解法和反例后运行 draft。详见 docs/LEVEL-FORMAT.md'}
}
function revise(p,all){
  const {work,id,revision}=p
  const next=all.at(-1)+1
  expect(next<=2147483647,'修订号超出范围')
  const base=join(work,'data','levels',id)
  const from=join(base,String(revision)), to=join(base,String(next))
  const docs=['level','solution','acceptance',...(existsSync(join(from,'layout.json'))?['layout']:[])].map(name=>{
    const data=json(normal(join(from,name+'.json')))
    if(name!=='layout'||Object.hasOwn(data,'revision'))data.revision=next
    return [name,data]
  })
  const tmp=mkdtempSync(join(work,'selfcheck','revision-'))
  for(const [name,data] of docs)store(join(tmp,name+'.json'),data)
  const settings=[]
  for(const suffix of ['visual','input','fit']){
    const source=join(work,'selfcheck',p.key+'.'+suffix+'.json')
    if(!existsSync(source))continue
    const dest=join(work,'selfcheck',id+'@'+next+'.'+suffix+'.json')
    expect(!existsSync(dest),'下一修订已存在配置 '+suffix)
    const data=json(normal(source))
    if(suffix!=='fit'){
      expect(data?.revision===revision,'旧修订配置与版本不匹配 '+suffix)
      data.revision=next
    }
    settings.push({dest,data})
  }
  const written=[]
  try{
    for(const {dest,data} of settings){store(dest,data);written.push(dest)}
    renameSync(tmp,to)
  }catch(e){
    for(const dest of written)renameSync(dest,join(tmp,'saved-'+written.indexOf(dest)+'.json'))
    throw e
  }
  return {key:id+'@'+next,path:relative(root,to),from:p.key,next:'只复制源文件及选用的自检配置。核对配置后重新采图和检查，旧结论不继承'}
}
function execute(file,params,work,env){
  const result=spawnSync(process.execPath,[join(runtime,file),...params],{
    cwd:work,encoding:'utf8',maxBuffer:32*1024*1024,env:{...env,NODE_OPTIONS:'',NODE_PATH:'',CATALOG:join(runtime,'catalog'),LEVELS:join(work,'data','levels')}
  })
  return {exitCode:result.status??1,stdout:result.stdout??'',stderr:result.error?.message||result.stderr||''}
}
function hint(action,key,report){
  const notes=[]
  if(action==='layout'){
    const outside=report.issues.filter(i=>i.code==='framing-outside').length
    if(outside)notes.push('活动区外 '+outside+' 条几何记录')
    if(report.issues.length)notes.push('布局问题 '+report.issues.length+' 条')
    if(report.steps.length)notes.push('建议位姿尚需对照源文件')
    if(report.stable.status==='unknown')notes.push('稳定态待采集')
  }else if(action==='draft'||action==='inputs'){
    const input=action==='draft'?report.inputs:report
    const coverage=input.framing?.coverage
    if(coverage?.outside.length)notes.push('活动区外 '+coverage.outside.length+' 条几何记录')
    if(coverage?.pending.length)notes.push('取景待实测 '+coverage.pending.length+' 条')
    if(input.issues.length)notes.push('输入问题 '+input.issues.length+' 条')
    if(input.pending.length)notes.push('输入待实测 '+input.pending.length+' 条')
    if(report.visual&&report.visual.status!=='measured')notes.push('三维质量 '+report.visual.status)
  }
  if(notes.length)console.error('待复核 '+notes.join('，')+'。运行 node tools/level.mjs diagnose '+key+' --review')
}
function core(action,params,work,kit){
  const review=action==='diagnose'&&params[1]==='--review'
  const config=join(work,'budget.json')
  // The review reader first recovers attributable history, even if this budget is damaged.
  const budget=!review&&existsSync(config)?JSON.stringify(json(normal(config))):undefined
  const kitHash=budget?hash(kit.digest+budget):kit.digest
  const attempt=mkdtempSync(join(folder(work,'selfcheck'),Date.now()+'-'))
  store(join(attempt,'command.json'),{op:action,args:params,started:new Date().toISOString()})
  const env={...process.env,ATTEMPT:attempt,KIT_HASH:kitHash,KIT_BYTES:String(kit.bytes)}
  delete env.LEVEL_BUDGET
  if(budget!==undefined)env.LEVEL_BUDGET=budget
  const result=execute('tools/kit.mjs',[action,...params],work,env)
  const reviewed=review&&result.exitCode===0?JSON.parse(result.stdout):undefined
  store(join(attempt,'result.json'),{...result,kitHash:reviewed?reviewed.review.identity.kitHash:kitHash})
  console.error('记录 '+relative(root,attempt))
  if(result.exitCode!==0)throw Error(result.stderr.trim()||'E_TOOL '+action)
  const report=reviewed??JSON.parse(result.stdout)
  hint(action,params[0],report)
  return report
}
async function main(){
  if(!op||op==='help'||op==='--help')return console.log(help.join('\n'))
  if(op==='environment'){
    expect(!args.length||args.length===1&&args[0]==='--static')
    const {probeEnvironment}=await import('./environment.mjs')
    const {verifyInstallation}=await import('./transfer.mjs')
    const staticOnly=args.length>0
    let outputDir,error
    try{outputDir=mkdtempSync(join(folder(root,'.author-check'),'env-'))}catch(e){error=e}
    const report=await probeEnvironment({root,verify:()=>{if(error)throw error;return verifyInstallation(root)},staticOnly,outputDir})
    say(report)
    if(!report.staticReady||!staticOnly&&!report.graphicsReady)process.exitCode=1
    if(outputDir)store(join(outputDir,'environment.json'),report)
    return
  }
  const kit=verify()
  if(op==='transfer')return say(await (await import('./transfer.mjs')).transferCLI(args,root))
  if(op==='batch'){
    const result=await (await import('./batch.mjs')).batchCLI(args,root)
    say(result)
    if(['run','resume'].includes(args[0])&&result.status!=='complete')process.exitCode=1
    return
  }
  const env={...process.env}
  if(op==='doctor'){
    expect(!args.length||args.length===1&&args[0]==='--static')
    const dir=folder(root,'.author-check')
    return say(core('preflight',args,dir,kit))
  }
  if(['author','assets','capabilities','choose','validate'].includes(op)){
    const file=op==='choose'?'catalog/choose.mjs':op==='validate'?'contracts/cli.mjs':'contracts/author.mjs'
    const params=op==='assets'?['assets',...args]:op==='capabilities'?['list',...args]:args
    if(file==='contracts/author.mjs')expect(['list','search','inspect','assets','refs','assess'].includes(params[0]))
    if(op==='choose')expect(args.length===1)
    const result=execute(file,params,root,env)
    process.stdout.write(result.stdout)
    process.stderr.write(result.stderr)
    process.exitCode=result.exitCode
    return
  }
  const review=op==='diagnose'&&args.includes('--review')
  if(review)expect(args.length===2&&args[1]==='--review'&&identity(args[0]).revision,
    'diagnose <id>@<revision> --review 需要显式修订号')
  const parent=review?normal(join(root,'projects'),true):folder(root,'projects')
  if(op==='list'){
    expect(!args.length)
    return say(readdirSync(parent).map(id=>{
      const work=normal(join(parent,id),true)
      walk(work,()=>{})
      return {id,revisions:revisions(work,id)}
    }))
  }
  expect(commands.includes(op)||op==='create'||op==='revise')
  const {id,revision:requested}=identity(args[0])
  if(op==='create'){
    expect(!requested&&args.length<=2&&(!args[1]||/^\d+$/.test(args[1])))
    return say(create(parent,id,Number(args[1]??42)))
  }
  expect(args.length===1||op==='preview'&&args.length===2||review)
  expect(readdirSync(parent).includes(id),'未找到项目 '+id+'，请先 create 或 list')
  const work=normal(join(parent,id),true)
  walk(work,()=>{})
  if(review){
    normal(join(work,'selfcheck'),true)
    return say(core(op,args,work,kit))
  }
  const all=revisions(work,id)
  const revision=requested||all.at(-1)
  expect(all.includes(revision)&&revision<=2147483647,'未找到修订，请使用 list')
  const key=id+'@'+revision
  const p={root,id,revision,key,work}
  if(op==='revise')return say(revise(p,all))
  if(op==='preview'){
    const port=Number(args[1]??0)
    expect(port===0||Number.isInteger(port)&&port>=1024&&port<=65535,'端口应为 0 或 1024–65535')
    const {preview}=await import('./play.mjs')
    const {url,gameUrl}=await preview({...p,port})
    return say({key,url,gameUrl})
  }
  if(op==='export'){
    const {exportGame}=await import('./play.mjs')
    const proposal=core('verified',[key],work,kit)
    return say(await exportGame({...p,proposal}))
  }
  say(core(op,[key],work,kit))
}
main().catch(error=>{console.error(error.message);process.exitCode=1})
