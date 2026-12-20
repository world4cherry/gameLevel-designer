import {resolve} from 'node:path'
import {isDeepStrictEqual as equal} from 'node:util'
import {capabilityReferences} from '../../contracts/author'
import {validHash} from '../../tools/approval'
import {assess,options,plan,requireInteraction} from '../../tools/replay-core'
import type {Entry,Report} from '../shared/types'
import type {Approved} from './approved'
import type {Revision} from './snapshot'
import {checkObservation} from '../../tools/trace-audit'
import {file,json,manifest,sha,tree} from './manifest'

function check(ok:unknown,field:string):asserts ok{
  if(!ok)throw Error('E_AUTHOR 作者自检核验失败 '+field)
}
type Images=Map<string,{path:string;hash:string}>

// Resolve only fixed names or validated relative identifiers in the received
// copy. The operator's original --levels and capture paths are provenance.
export function attachAuthors(root:string,{a}:Approved,entries:Entry[],items:Map<string,Revision>,
  images:Images,checks:Map<string,(()=>void)[]>){
  const attempts=tree(resolve(root,'selfcheck'))
  const proposals=[...attempts.keys()].filter(p=>p.endsWith('/proposal.json')).sort()
  check(proposals.length,'selfcheck/*/proposal.json')
  const used=new Set<string>()
  for(const name of proposals){
    const match=/^(\d{13}-[\w-]+)\/proposal\.json$/.exec(name)
    check(match,'proposal.json')
    const proposal=attempts.get(name)!,p=json(proposal)
    const e=entries.find(e=>e.key===p.key)
    if(!e)continue
    const {key,id,revision,seed}=e,v=String(revision)
    const item=items.get(key)!,prefix='levels/'+id+'/'+v+'/'
    const get=(path:string)=>json(attempts.get(path)!)
    const attempt=match[1],command=get(attempt+'/command.json'),result=get(attempt+'/result.json')
    check(command.op==='check'&&equal(command.args,[key,p.task])&&result.exitCode===0&&
      result.kitHash===p.kitHash&&equal(JSON.parse(result.stdout),p),'check')
    check(p.schemaVersion===1&&p.role==='author'&&p.scope==='E03'&&/^[\w.-]{1,96}$/.test(p.task)&&
      p.seed===seed&&p.path==='data/levels/'+id+'/'+v&&p.hash===item.source&&validHash(p.kitHash)&&
      p.parent===a.members.find(m=>m.key===key)!.parent&&equal(p.capabilities,capabilityReferences(item.level)),
      'proposal.json')
    check(p.origin.commit===a.source.commit&&p.origin.dirty===a.source.dirty&&
      p.players.release===a.playerHash&&p.players.observe===a.observeHash,'players')
    const data=tree(resolve(root,p.path))
    const files=[...data.keys()].sort().map(name=>({name,bytes:data.get(name)!.length,sha256:sha(data.get(name)!)}))
    check(manifest(data).hash===item.source&&equal(files,p.files)&&
      equal(p.assets,json(data.get('resources.json')!).externalAssets),'交付清单')
    const capture=get(key+'.capture.json')
    const cover=/\/selfcheck\/(\d{13}-[\w-]+)$/.exec(capture.attempt.replaceAll('\\','/'))?.[1]
    check(cover&&equal(capture,p.capture)&&capture.hash===p.hash&&capture.kitHash===p.kitHash&&
      get(cover+'/result.json').exitCode===0&&get(cover+'/command.json').op==='cover'&&
      equal(get(cover+'/command.json').args,[key])&&sha(attempts.get(cover+'/release.webp')!)===e.coverHash,'封面')
    const run=/^evidence\/(replay-[\w-]+)\/summary\.json$/.exec(p.selfcheck.path.replaceAll('\\','/'))?.[1]
    check(run&&!used.has(run),'运行目录')
    used.add(run)
    const dir='evidence/'+run,replay=get(attempt+'/replay.json')
    check(replay.exitCode===0&&replay.stdout.split(/\r?\n/)[0]===dir,'replay.json')
    const bytes=tree(resolve(root,dir))
    const summary=json(bytes.get('summary.json')!),reportHash=sha(bytes.get('summary.json')!)
    check(p.selfcheck.sha256===reportHash&&equal(summary.errors,[])&&summary.commit===a.source.commit&&
      summary.dirty===a.source.dirty&&summary.buildHash===a.observeHash&&
      sha(bytes.get('build.tsv')!)===a.observeHash,'summary.json')
    const args=['--id',id,'--revision',v,'--levels',summary.levels,'--mode','both','--case','all','--viewport','390x844']
    check(equal(summary.command,args)&&summary.levels.replaceAll('\\','/').endsWith('/data/levels'),'command')
    const opts=options(args),content=new Map(item.data)
    for(const doc of ['acceptance.json','solution.json'])content.set(prefix+doc,data.get(doc)!)
    const expected=manifest(content)
    check(bytes.get('content-0.tsv')?.toString()===expected.tsv,'content-0.tsv')
    for(const [path,b] of content){
      check(bytes.get(path)?.equals(b),'回放内容')
      if(path.startsWith('models/'))check(file(resolve(root,'data',path)).equals(b),'模型')
    }
    const suite=plan(item,opts,item.level,json(data.get('solution.json')!),json(data.get('acceptance.json')!))
    const tests=opts.modes.flatMap(mode=>suite.trials.map(trial=>({mode,trial})))
    check(equal(tests.map(({mode,trial})=>mode+'/'+trial.kind+'/'+trial.id).sort(),p.selfcheck.cases)&&
      summary.cases.length===tests.length,'用例矩阵')
    const cases=tests.map(({mode,trial},i)=>{
      const stem='case-'+(i+1),path=dir+'/'+stem,row=summary.cases[i]
      const data=json(bytes.get(stem+'.json')!),trace=json(bytes.get(stem+'.frames.json')!)
      const png=bytes.get(stem+'.png')!,image=sha(png)
      check(row.path===path+'.json'&&row.id===id&&row.revision===revision&&row.mode===mode&&
        row.caseId===trial.id&&row.kind===trial.kind&&row.seed===seed&&row.result==='通过'&&!row.code&&
        data.levelId===id&&data.revision===revision&&data.seed===seed&&data.device.endsWith(' 390x844 '+mode)&&
        data.commit===summary.commit&&data.buildHash===a.observeHash&&data.caseId===trial.id&&
        data.result==='通过'&&!data.errorCode&&equal(data.failures,[])&&data.actual.observedSeed===seed&&
        data.actual.kind===trial.kind&&data.actual.contentHash===expected.hash&&
        equal(data.expected,{...trial.expected,timeoutMs:trial.timeoutMs,observeMs:trial.observeMs}),stem+'.json')
      check(equal(data.evidence,[path+'.frames.json',dir+'/content-0.tsv',dir+'/build.tsv',path+'.png'])&&
        equal(trace.errors,[])&&
        trace.seed===seed&&trace.tick===trace.frames.at(-1)?.tick&&equal(trace.dispatch,data.input)&&
        Array.isArray(trace.input)&&equal(trace.input,data.actual.samples),stem+' 轨迹或截图')
      checkObservation(trace,suite.level,mode,0,trial.steps,png,true,{report:data,trial,viewport:'390x844',legacy:true})
      const measured=assess(trace.frames,trial.expected)
      const actual={...measured.actual,raw:{...measured.actual.raw}}
      check(!measured.failures.length&&Object.entries(actual).every(([k,v])=>equal(v,data.actual[k])),stem+' 复算')
      if(trial.kind==='solution')requireInteraction(trace.frames,trace.input,measured.actual.firstSettlementTick)
      images.set(image,{path:resolve(root,path+'.png'),hash:image})
      return {mode,seed,name:trial.kind+' · '+trial.id,result:'通过',viewport:'390x844',image,
        detail:'结算次数 '+measured.actual.settlements+' · '+stem}
    })
    const replayHash=manifest(bytes).hash
    const material=new Map([...attempts].filter(([n])=>n.startsWith(attempt+'/')||n.startsWith(cover+'/')||n===key+'.capture.json'))
    const proof=sha(manifest(material).hash+replayHash)
    const report:Report={run,result:'通过',summary:p.task+' · 作者双输入自检，已核验交件与逐局轨迹',
      reportHash,proof,expected:tests.length,actual:cases.length,cases}
    e.selfchecks??=[]
    e.selfchecks.push(report)
    e.submission!.authors??=[]
    e.submission!.authors.push({run,result:report.result,proof,reportHash})
    checks.get(key)!.push(()=>{
      check(manifest(tree(resolve(root,dir))).hash===replayHash&&manifest(tree(resolve(root,p.path))).hash===item.source,'原始证据变化')
      for(const [name,b] of material)check(file(resolve(root,'selfcheck',name)).equals(b),'作者记录变化')
      for(const [name,b] of item.data)if(name.startsWith('models/'))check(file(resolve(root,'data',name)).equals(b),'模型变化')
    })
  }
}
