import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import type {Doc} from './author-capture'
import {visualPlan,type VisualPlan} from './visual-quality-plan'
import {visualQuality} from './visual-quality'
import type {Pick} from './visual-picks'
import {inputPreflight} from './input-diagnosis'
import {collectionLayout} from './framing-audit'

export function config(root:string,key:string,kind:'input'|'visual'|'fit'){
  const path=join(root,'selfcheck',key+'.'+kind+'.json')
  if(!existsSync(path))return {hash:null,value:undefined}
  const bytes=readFileSync(path)
  try{
    return {hash:createHash('sha256').update(bytes).digest('hex'),
      value:JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')) as unknown}
  }catch{throw Error('E_JSON /selfcheck/'+key+'.'+kind+'.json')}
}

export function settings(root:string,key:string,doc:Doc){
  const visual=config(root,key,'visual'),input=config(root,key,'input')
  const plan=visualPlan(doc.level,visual.value)
  const source=(name:string)=>JSON.parse(doc.data.get(name+'.json')!.toString('utf8').replace(/^\uFEFF/,''))
  const inputs=inputPreflight(doc.level,source('solution'),source('acceptance'),input.value,collectionLayout(doc),doc)
  return {plan,inputs,binding:{visual:visual.hash,input:input.hash}}
}

export function measure(doc:Doc,plan:VisualPlan,players:Record<string,string>,observation?:unknown,hits?:Pick[]){
  return visualQuality(doc,plan,{player:players.observe,observation,hits})
}

// A sample can cover a subset. An instance batch must cover every visual object.
export function subjects(quality:ReturnType<typeof measure>,plan:VisualPlan){
  if(plan.instances.length)return plan.instances.map(row=>row.id)
  return quality.objects.map(o=>o.id)
}
