import {mkdirSync,renameSync,writeFileSync,existsSync,mkdtempSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest'
import pins from './intake-pins.json'
import {makeMatrix,toolFiles,validKey,approvalRoot,loadApproval,digest,type Approval,type Member} from './approval'
import {verifyDelivery,guardOutput} from './production'
import {releaseFiles,navigation} from './publish'
import required from './candidate-cases.json'

type Proposal={schemaVersion:1,dataRef:string,previous?:string,defaultKey:string,
  entries:{key:string,parent:string|null}[]}
type Policy=Record<string,{negative:string[],random:boolean}>
const bytes=(v:unknown)=>Buffer.from(JSON.stringify(v))
const write=(p:string,b:Buffer|string)=>{
  mkdirSync(dirname(p),{recursive:true})
  writeFileSync(p,b,{flag:'wx'})
}
function copyMap(dir:string,files:Map<string,Buffer>){
  for(const [name,b] of files)write(resolve(dir,name),b)
}
function source(){
  const git=(...args:string[])=>execFileSync('git',args,{encoding:'utf8'}).trim()
  const files=toolFiles()
  return {commit:git('rev-parse','HEAD'),dirty:!!git('status','--porcelain')||!git('ls-files','index.html'),
    lock:sha(file('package-lock.json')),capabilities:sha(file('contracts/registry.json')),tools:manifest(files).hash}
}

export function prepareRange(proposal:Proposal,policy:Policy,levels:string){
  if(Object.keys(proposal).some(k=>!['schemaVersion','dataRef','previous','entries','defaultKey'].includes(k))||
     proposal.entries?.some(e=>Object.keys(e).some(k=>!['key','parent'].includes(k)))||proposal.schemaVersion!==1||!Array.isArray(proposal.entries)||!proposal.entries.length||
     !proposal.entries.some(e=>e.key===proposal.defaultKey)||typeof proposal.dataRef!=='string'||!proposal.dataRef.trim()||
     !policy||Object.keys(policy).length!==proposal.entries.length)throw Error('E_SCOPE /proposal')
  const prior=proposal.previous===undefined?undefined:loadApproval(proposal.previous)
  const ids=new Set<string>(),members:Member[]=[],delivery=new Map<string,Buffer>(),runtime=new Map<string,Buffer>()
  for(const {key,parent} of proposal.entries){
    if(!validKey(key)||!Object.hasOwn(policy,key))throw Error('E_SCOPE /key '+key)
    const [id,v]=key.split('@'),revision=Number(v)
    if(ids.has(id)||parent!==null&&(!validKey(parent)||parent.split('@')[0]!==id||Number(parent.split('@')[1])>=revision))
      throw Error('E_SCOPE /parent or duplicate '+key)
    const prev=prior?.members.find(m=>m.id===id)
    if(prev&&prev.key!==key&&parent!==prev.key)throw Error('E_SCOPE /parent '+key)
    ids.add(id)
    const dir=resolve(levels,id,v)
    const {info,data,models,level}=verifyDelivery(dir)
    if(info.id!==id||info.revision!==revision)throw Error('E_REF /proposal/key '+key)
    if(prev?.key===key&&prev.delivery!==info.hash)throw Error('E_HASH 同修订交付冲突 '+key)
    const p=policy[key],negative=p.negative
    const cases=json(data.get('acceptance.json')!).cases
    const authored:string[]=cases.map((c:any)=>c.id)
    const minimum=required[key as keyof typeof required]??[]
    if(typeof p.random!=='boolean'||(!p.random&&level.objects.some(o=>o.behaviors?.some(b=>b.type==='wander')))||
      !Array.isArray(negative)||negative.length===0||new Set(negative).size!==negative.length||
      negative.some(n=>!authored.includes(n))||minimum.some(n=>!negative.includes(n))||
      cases.some((c:any)=>c.expected.settlements!==0))throw Error('E_MATRIX /'+key+'/negative or random')
    const own=new Map<string,Buffer>()
    for(const [name,b] of data){
      const path='levels/'+id+'/'+v+'/'+name
      delivery.set(path,b)
      if(name==='level.json'||name==='art.json')own.set(path,b)
    }
    for(const [name,b] of models){
      delivery.set('models/'+name,b)
      own.set('models/'+name,b)
    }
    for(const [path,b] of own)runtime.set(path,b)
    members.push({key,id,revision,parent,seed:info.seed,label:level.scene.title||id+' · '+v,random:p.random,
      negative,extra:authored.filter(n=>!negative.includes(n)),delivery:info.hash,content:manifest(own).hash,
      cover:sha(data.get('preview.webp')!)})
  }
  const nav=navigation(members,levels,proposal.defaultKey)
  return {members,delivery,runtime,nav}
}
// The optional private review runs on the exact bytes selected for archiving.
// A refused review must not publish an approval or reserve revision identities.
export function approve(proposal:Proposal,policy:Policy,levels:string,
  review?:(candidate:Approval)=>Buffer){
  const {members,delivery,runtime,nav}=prepareRange(proposal,policy,levels)
  const base=resolve('evidence/approved')
  const dist=new Map(releaseFiles('dist').map(name=>[name,file(resolve('dist',name))]))
  const observe=tree('dist-test')
  if(!observe.has('index.html'))throw Error('E_MISSING /observe')
  const range={schemaVersion:1 as const,defaultKey:proposal.defaultKey,previous:proposal.previous??null,
    dataRef:proposal.dataRef,members,navigationHash:sha(bytes(nav))}
  const matrix=makeMatrix(members)
  const a:Approval={...range,source:source(),rangeHash:digest(range),matrix,matrixHash:digest(matrix),
    playerHash:manifest(dist).hash,observeHash:manifest(observe).hash}
  const pkg=new Map<string,Buffer>()
  for(const [p,b] of dist)pkg.set('site/'+p,b)
  for(const [p,b] of observe)pkg.set('observe/'+p,b)
  for(const [p,b] of runtime)pkg.set('site/'+p,b)
  for(const [p,b] of delivery)pkg.set('production/'+p,b)
  pkg.set('site/navigation.json',bytes(nav))
  pkg.set('approval.json',bytes(a))
  pkg.set('package-lock.json',file('package-lock.json'))
  pkg.set('registry.json',file('contracts/registry.json'))
  const tools=toolFiles()
  if(manifest(tools).hash!==a.source.tools)throw Error('E_CHANGED /tools')
  for(const [name,b] of tools)pkg.set('workshop/'+name,b)
  pkg.set('workshop/package-lock.json',file('package-lock.json'))
  // The private recovery package also contains the offline proofs. Only
  // referenced GLBs are archived. None of this is in the published site.
  if([...delivery.keys()].some(p=>p.startsWith('models/'))){
    const catalog=resolve(process.env.CATALOG??'../art-review/catalog')
    for(const [name,expected] of Object.entries(pins)){
      const b=file(resolve(catalog,name))
      if(sha(b)!==expected)throw Error('E_PROOF '+name)
      pkg.set(name.startsWith('../')?'art-review/'+name.slice(3):'art-review/catalog/'+name,b)
    }
    for(const [p,b] of delivery)if(p.startsWith('models/'))pkg.set('art-review/catalog/objects/'+p.slice(7),b)
  }
  if(review)pkg.set('handoff.json',review(structuredClone(a)))
  const whole=manifest(pkg)
  const root=approvalRoot(whole.hash)
  mkdirSync(base,{recursive:true})
  for(const m of members){
    const p=resolve(base,'identities',m.key+'.sha256')
    if(existsSync(p)&&file(p).toString()!==m.delivery)throw Error('E_HASH 同修订交付冲突 '+m.key)
  }
  if(!existsSync(root)){
    const tmp=mkdtempSync(resolve(base,'.pending-'))
    copyMap(tmp,pkg)
    if(manifest(tree(tmp)).hash!==whole.hash)throw Error('E_HASH /pending')
    renameSync(tmp,root)
  }
  loadApproval(whole.hash)
  for(const m of members){
    const p=resolve(base,'identities',m.key+'.sha256')
    if(!existsSync(p))write(p,m.delivery)
    if(file(p).toString()!==m.delivery)throw Error('E_HASH 同修订交付冲突 '+m.key)
  }
  return {id:whole.hash,root,range:a.rangeHash,plan:a.matrixHash,expected:a.matrix.length}
}
export function restore(id:string,out:string,siteOnly=false){
  const approval=loadApproval(id)
  guardOutput(out,resolve('evidence/approved'))
  const pkg=tree(approvalRoot(id)),result=new Map<string,Buffer>()
  if(manifest(pkg).hash!==id)throw Error('E_HASH /restore')
  for(const [p,b] of pkg)if(!siteOnly||p.startsWith('site/'))result.set(siteOnly?p.slice(5):p,b)
  const sealed=manifest(result)
  mkdirSync(dirname(out),{recursive:true})
  if(existsSync(out))throw Error('E_EXISTS /out')
  const tmp=mkdtempSync(resolve(dirname(out),'.restore-'))
  copyMap(tmp,result)
  if(manifest(tree(tmp)).hash!==sealed.hash)throw Error('E_HASH /out')
  if(!siteOnly){
    // A working recovery view is separate from its immutable input archive.
    const work=resolve(tmp,'workshop')
    copyMap(resolve(work,'evidence/approved',id),pkg)
    for(const m of approval.members){
      if(!validKey(m.key))throw Error('E_SCOPE /restore')
      write(resolve(work,'evidence/approved/identities',m.key+'.sha256'),m.delivery)
    }
    for(const [p,b] of pkg){
      if(p==='site/index.html'||p.startsWith('site/assets/'))write(resolve(work,'dist',p.slice(5)),b)
      if(p.startsWith('observe/'))write(resolve(work,'dist-test',p.slice(8)),b)
    }
    if(manifest(tree(resolve(work,'evidence/approved',id))).hash!==id)throw Error('E_HASH /recovered')
  }
  renameSync(tmp,out)
  return {id,out,archiveHash:sealed.hash,siteOnly,workingDirectory:siteOnly?undefined:resolve(out,'workshop')}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [cmd,first,second,third,...extra]=process.argv.slice(2)
  if(cmd==='approve'&&first&&second&&!extra.length)
    console.log(JSON.stringify(approve(json(file(first)),json(file(second)),third??'../production/levels')))
  else if(['publish','restore'].includes(cmd)&&first&&second&&!third)
    console.log(JSON.stringify(restore(first,second,cmd==='publish')))
  else if(cmd==='verify'&&first&&!second)console.log(JSON.stringify(loadApproval(first),null,2))
  else throw Error('approve <proposal.json> <policy.json> [levels] | verify <id> | publish|restore <id> <new-dir>')
}
