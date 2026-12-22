declare const __AUTHOR_KIT__: boolean
import {parseArgs} from 'node:util'
import {readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {validate} from '../contracts/validate'
import type {Level} from '../engine/types'

export type Step = {
  type:'click'|'down'|'move'|'up'|'wait', target?:string, x?:number, y?:number,
  durationMs:number, timeoutMs:number, world?:[number,number,number],repeat?:true
}
type Raw = Record<string,number|boolean>
type Expected = {raw:Raw,tolerance:number,settlements:number}
export type Trial = {
  kind:'solution'|'author'|'probe', id:string, steps:Step[], timeoutMs:number,
  observeMs:number, expected:Expected
}
export type Selection = {id:string,revision:number}
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/
function integer(name:string,value:string,min:number,max:number){
  const n=Number(value)
  if(!/^(0|[1-9]\d*)$/.test(value)||n<min||n>max) throw Error('E_RANGE /'+name+' '+value)
  return n
}
function select(id:string,v:string):Selection{
  if(!idPattern.test(id)) throw Error('E_ID /id '+id)
  return {id,revision:integer('revision',v,1,2147483647)}
}
function folders(path:string){
  return readdirSync(path,{withFileTypes:true}).filter(f=>f.isDirectory()).map(f=>f.name).sort()
}
export function options(args:string[]){
  uniqueOptions(args)
  const str={type:'string'} as const
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
    id:str,revision:str,seed:str,mode:str,levels:str,case:str,viewport:str,'timeout-ms':str,'offset-x':str,all:{type:'boolean'}
  }})
  const levels=resolve(v.levels??process.env.LEVELS??(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'data/levels':'../production/levels'))
  const mode=v.mode??'touch',kind=v.case??'all'
  if(v.viewport!==undefined&&v.viewport!=='390x844')throw Error('E_RANGE /viewport')
  if(!['touch','mouse','both'].includes(mode)) throw Error('E_MODE /mode '+mode)
  if(!['solution','author','all'].includes(kind)) throw Error('E_CASE /case '+kind)
  const named=v.id!==undefined||v.revision!==undefined
  if(Number(!!v.all)+Number(named)+Number(positionals.length>0)>1)
    throw Error('E_CONFLICT /all /id /revision /positionals')
  const selections=v.all ? folders(levels).flatMap(id=>{
    const revisions=folders(resolve(levels,id))
    if(!revisions.length) throw Error('E_EMPTY /revision '+id)
    return revisions.map(rev=>select(id,rev))
  }) : named ? [select(v.id??'',v.revision??'')] :
    typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?[]:(positionals.length?positionals:['1','2']).map(rev=>select('lab',rev))
  if(!selections.length) throw Error('E_EMPTY /levels '+levels)
  return {levels,selections,kind,modes:mode==='both'?['mouse','touch']:[mode],viewport:v.viewport,
    legacy:typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?false:args.every(arg=>!arg.startsWith('-')),
    seed:v.seed===undefined?undefined:integer('seed',v.seed,0,4294967295),
    timeout:v['timeout-ms']===undefined?undefined:integer('timeout-ms',v['timeout-ms'],1,3600000),
    offset:integer('offset-x',v['offset-x']??'0',0,65535)}
}
export function uniqueOptions(args:string[]){
  const seen=new Set<string>()
  for(const arg of args)if(arg.startsWith('--')){
    const key=arg.split('=')[0]
    if(seen.has(key))throw Error('E_DUPLICATE /'+key.slice(2))
    seen.add(key)
  }
}
export type Options=ReturnType<typeof options>

// A raw pointerdown on the background, or a hit on a decoration, is not a game
// action. Require an accepted action by the first settlement, on the same object.
export function requireInteraction(frames:any[],samples:any[],settled:number|null){
  const hits=new Map<string,number>()
  for(const e of samples){
    if(e.type==='pointerdown'&&e.hitId!=null&&!hits.has(e.hitId)) hits.set(e.hitId,e.tick)
  }
  for(const frame of frames){
    if(settled===null||frame.tick>settled) break
    for(const action of frame.inputs??[]){
      const tick=hits.get(action.id)
      if(tick!==undefined&&tick<frame.tick&&['push','grab','toggle','eliminate'].includes(action.type)) return
    }
  }
  throw Error('E_INTERACTION /steps no accepted input before first settlement at tick '+settled)
}

// Cross-validate the supplied documents before creating the per-run seeded copies.
export function plan(selection:Selection,opts:Options,source:Level,solution?:any,acceptance?:any){
  validate('Level',source)
  if(source.id!==selection.id) throw Error('E_REF Level /id '+selection.id)
  if(source.revision!==selection.revision) throw Error('E_REF Level /revision '+selection.revision)
  const seed=opts.seed??source.seed,level={...source,seed}
  const trials:Trial[]=[]
  const documents:Record<string,unknown>={level}
  if(opts.kind!=='solution'){
    validate('Acceptance',acceptance,source)
    if(acceptance.cases[0].source!=='author') throw Error('E_SOURCE Acceptance /cases/0/source author only')
    documents.acceptance={...acceptance,seed}
    for(const [i,c] of acceptance.cases.entries()){
      for(const key of Object.keys(c.expected.raw)){
        if(key.startsWith('objects/')&&!source.objects.some(o=>o.id===key.split('/')[1]))
          throw Error('E_REF Acceptance /cases/'+i+'/expected/raw '+key)
      }
      const budget=c.steps.reduce((sum:number,s:Step)=>sum+s.timeoutMs,c.observeMs+1000)
      trials.push({...c,kind:'author',timeoutMs:Math.min(opts.timeout??budget,budget)})
    }
  }
  if(opts.kind!=='author'){
    validate('Solution',solution,source)
    documents.solution={...solution,seed}
    const solve:Trial={kind:'solution',id:'solve',steps:solution.steps,observeMs:0,
      timeoutMs:Math.min(opts.timeout??solution.timeoutMs,solution.timeoutMs),
      expected:{raw:{},tolerance:0,settlements:1}}
    if(opts.legacy&&selection.revision===1) trials.unshift({...solve,kind:'probe',id:'timeout',timeoutMs:50})
    trials.push(solve)
  }
  return {level,documents,trials}
}

// Slash-delimited paths address a scalar on the last physical frame. Objects use
// IDs (including dots and numeric IDs), never an array index or an expression.
function scalar(frame:any,key:string){
  let value=frame
  const parts=key.split('/')
  if(parts[0]==='objects'){
    parts.shift()
    const id=parts.shift()
    value=frame.objects?.find((o:any)=>o.id===id)
  }
  for(const part of parts){
    if(!value||typeof value!=='object'||!Object.hasOwn(value,part)) return
    value=value[part]
  }
  if(typeof value==='boolean'||Number.isFinite(value)) return value as boolean|number
}
export function assess(frames:any[],expected:Expected){
  if(!Array.isArray(frames)||!frames.length) throw Error('E_TRACE /frames')
  let settlements=0,firstSettlementTick:number|null=null
  for(const [tick,f] of frames.entries()){
    if(f?.tick!==tick||!Number.isSafeInteger(f.events)||f.events<0)
      throw Error('E_TRACE /frames/'+tick+' tick or events missing')
    if(f.events) firstSettlementTick??=tick
    settlements+=f.events
  }
  const failures:string[]=[],raw:Raw=Object.create(null)
  for(const [key,want] of Object.entries(expected.raw)){
    const got=scalar(frames.at(-1),key)
    const path='/expected/raw/'+key.replaceAll('~','~0').replaceAll('/','~1')
    if(got===undefined) failures.push(path+' missing or invalid')
    else {
      raw[key]=got
      if(typeof want==='number'&&typeof got==='number' ? Math.abs(got-want)>expected.tolerance : got!==want)
        failures.push(path+' expected '+want+', got '+got)
    }
  }
  if(settlements!==expected.settlements)
    failures.push('/expected/settlements expected '+expected.settlements+', got '+settlements)
  return {actual:{raw,settlements,firstSettlementTick,tick:frames.at(-1).tick},failures}
}
