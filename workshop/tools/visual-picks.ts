import {readFileSync,lstatSync,realpathSync} from 'node:fs'
import {join,resolve,basename,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import type {Doc} from './author-capture'
import {diagnoseInput,readIntents} from './input-diagnosis'

const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
function bytes(path:string){
  const st=lstatSync(path)
  if(!st.isFile()||st.nlink!==1||realpathSync(path)!==resolve(path))throw Error('E_PATH /review-art')
  return readFileSync(path)
}
const parse=(b:Buffer)=>JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''))
export type Pick={id:string,actual:string|null,tick:number,mode:string,caseId:string,step:number,displacement:number|null}

// Recompute intended picks from the same checked run on both sides of the desk.
// A declared occlusion is an input test, not an expected hit on the hidden object.
export function visualPicks(root:string,doc:Doc,proposal:any,kitHash:string,players:Record<string,string>,
  binding:{visual:string|null,input:string|null}){
  const proof=proposal?.selfcheck
  const key=doc.info.id+'@'+doc.info.revision
  if(!/^evidence\/replay-[\w-]+\/summary\.json$/.test(proof?.path??'')||proposal.key!==key||
    proposal.kitHash!==kitHash||proposal.hash!==doc.info.hash||!same(proposal.binding,binding)||
    !same(proposal.players,players))throw Error('E_STALE /review-art 请重新检查当前修订')
  const path=resolve(root,proof.path)
  const b=bytes(path),report=parse(b)
  const run=dirname(path)
  if(hash(b)!==proof.sha256||report.errors.length||report.buildHash!==players.observe||
    report.commit!=='kit-'+kitHash||report.inputHash!==binding.input)throw Error('E_STALE /review-art/check')
  const solution=parse(doc.data.get('solution.json')!),acceptance=parse(doc.data.get('acceptance.json')!)
  const tests=[...acceptance.cases.map((t:any)=>({...t,kind:'author'})),
    {...solution,kind:'solution',id:'solve',observeMs:0}]
  const raw=binding.input?bytes(join(run,'input.json')):undefined
  if(raw&&hash(raw)!==binding.input)throw Error('E_STALE /review-art/input')
  const intents=readIntents(doc.level,tests,raw?parse(raw):undefined)
  const expected=['mouse','touch'].flatMap(mode=>tests.map(test=>({mode,test})))
  if(report.cases.length!==expected.length)throw Error('E_STALE /review-art/coverage')
  const hits:Pick[]=[],traces:string[]=[]
  for(const [i,{test,mode}] of expected.entries()){
    const c=report.cases[i],name='case-'+(i+1)
    if(c.mode!==mode||c.kind!==test.kind||c.caseId!==test.id||c.result!=='通过'||
      c.id!==doc.info.id||c.revision!==doc.info.revision||c.seed!==doc.info.seed||
      c.path!=='evidence/'+basename(run)+'/'+name+'.json')throw Error('E_STALE /review-art/case')
    const buf=bytes(join(run,name+'.frames.json'))
    traces.push(hash(buf))
    const trace=parse(buf)
    const view=mode==='touch'?{width:390,height:844}:{width:1280,height:720}
    const diagnosis=diagnoseInput(trace,test,view,undefined,intents)
    if(diagnosis.firstError||!same(JSON.parse(JSON.stringify(diagnosis.gestures)),trace.diagnosis?.gestures))
      throw Error('E_STALE /review-art/gestures')
    for(const g of diagnosis.gestures){
      if(g.intent?.result==='blocked'||!g.expected)continue
      if(g.expected!==g.hit||g.step===null)throw Error('E_STALE /review-art/pick')
      hits.push({id:g.expected,actual:g.hit,tick:g.tick,step:g.step,caseId:test.id,mode,displacement:g.displacement})
    }
  }
  return {hits,traces,summary:proof.sha256}
}
