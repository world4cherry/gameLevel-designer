import {expect,it} from 'vitest'
import {projectItem,allowedCommand} from './review'
import type {DeskState,Details,Event} from '../shared/batch-types'

const source={index:1,key:'lab@2',sha256:'a'.repeat(64),volume:1,bytes:12,loss:false,status:'passed',attempts:1,
  history:[{status:'passed',receipt:'proof'}]}
const details:Details={graphics:true,environment:'WebGL 2',issues:[],
  images:['390x844','360x800','430x932','1280x720'].map(size=>({size,src:'image',overlay:'bounds'})),
  cases:['mouse','touch'].map(mode=>({id:'case',mode,kind:'solution',status:'passed',detail:''})),
  objects:[{id:'orb',label:'Orb',status:'review',detail:'人工复核'}]}
const row=projectItem('first',source,details,[])
const event:Event={batch:'first',key:source.key,seq:1,time:'time',note:'ok',action:'approve',proof:row.proof}
const state:DeskState={token:'live',mode:'演练',events:[],batches:[
  {id:'first',rows:[row],title:'首交',version:'1',pin:'x',canRun:false,canResume:false,canFeedback:true,status:'complete'}]}
const approve={action:'approve',batch:'first',token:'live',key:'lab@2'}

it('records functional approval separately from review, device and release',()=>{
  expect(allowedCommand(approve,state)).toEqual(approve)
  expect(row.axes.functional).toBe('review')
  const approved=projectItem('first',source,details,[event])
  expect(approved.axes).toEqual({technical:'passed',functional:'passed',art:'review',
    device:'pending',experience:'pending',release:'blocked'})
  expect(approved.actions).toEqual(['reopen'])
})
it.each([{graphics:false},{cases:details.cases.slice(0,1)},{images:Array(4).fill(details.images[0])},
  {objects:[]},{objects:details.objects.map(o=>({...o,status:'failed' as const}))}])(
  'blocks incomplete proof without removing past approval',change=>{
    const item=projectItem('first',source,{...details,...change},[event])
    expect(item.events).toEqual([event])
    expect(item.decision).toBe('pending')
    expect(item.actions).not.toContain('approve')
    expect(item.axes.technical).toBe('blocked')
  })
it('never transfers approval to another attempt, batch, revision or a row with lost history',()=>{
  for(const change of [{loss:true},{key:'lab@3'},{history:[{status:'passed',receipt:'other'}]}]){
    expect(projectItem('first',{...source,...change},details,[event]).decision).toBe('pending')
  }
  expect(projectItem('second',source,details,[event]).decision).toBe('pending')
  expect(projectItem('first',{...source,loss:true},details,[event]).actions).not.toContain('approve')
})
it('keeps an environment failure separate from an actual failing case even on return',()=>{
  const failed={...source,status:'failed'}
  const d={...details,graphics:false}
  const {proof}=projectItem('first',failed,d,[])
  const returned=projectItem('first',failed,d,[{...event,proof,action:'return'}])
  expect(returned.decision).toBe('returned')
  expect(returned.axes.functional).toBe('blocked')
  expect(projectItem('first',failed,{...details,cases:details.cases.map(c=>({...c,status:'failed'}))},[]).axes.functional).toBe('failed')
})
it('blocks unsupported input precision while preserving a simultaneous functional counterexample',()=>{
  const failed={...source,status:'failed'}
  const offset={...details.cases[0],status:'blocked' as const,detail:'E_OFFSET'}
  const only=projectItem('first',failed,{...details,cases:[offset,details.cases[1]]},[])
  expect(only.axes).toMatchObject({technical:'blocked',functional:'blocked',release:'blocked'})
  expect(only.actions).not.toContain('approve')
  const mixed=projectItem('first',failed,{...details,cases:[offset,{...details.cases[1],status:'failed'}]},[])
  expect(mixed.axes.functional).toBe('failed')
})

it.each([{token:'stale'},{key:'lab@3'},{action:'return',note:' '},{action:'reopen',note:'again'},
  {action:'run'},{action:'resume'},{action:'release'},{home:'private'},{note:'x'.repeat(501)}])(
  'rejects commands not authorized by the current snapshot',change=>{
    expect(()=>allowedCommand({...approve,...change},state)).toThrow()
  })
