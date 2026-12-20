import { describe, expect, it } from 'vitest'
import { validate } from './validate'
import { editObjects, findCapabilities } from './author'
import type { Level, Spec } from '../engine/types'
import sample from './examples/level.json'
import schema from './Level.schema.json'

const book:Spec = {
  id:'item', prefab:'book@1', tags:['prop'], position:[0,0.1,0], rotation:[0,30,0],
  physics:{type:'dynamic',mass:2,translations:[true,true,false],rotations:[false,true,false]},
  behaviors:[{type:'drag',plane:'XZ',lift:.4},{type:'snap',position:[1,.1,0],radius:.5,rotation:[0,0,0],lock:true}]
}
const base:Level = {
  schemaVersion:1,id:'fixture',revision:1,seed:42,scene:{template:'studio@1',gravity:[0,-9.81,0],camera:'perspective'},
  objects:[book],zones:[],winCondition:{type:'at',target:'item',position:[1,.1,0],tolerance:.1},
  onWin:[{type:'showSuccess',message:'完成',motion:{target:'item',to:[2,.1,0],seconds:5}}]
}

it('supports projected world points and repeated clicks only after a press',()=>{
  const solution={schemaVersion:1,levelId:base.id,revision:1,seed:42,timeoutMs:10000}
  const press={type:'click',world:[1,0,-1],durationMs:40,timeoutMs:3000}
  const replay={type:'click',repeat:true,durationMs:40,timeoutMs:3000}
  const check=(...steps:object[])=>validate('Solution',{...solution,steps},base)
  check(press,replay)
  expect(()=>check(replay)).toThrow('E_SEQUENCE')
  expect(()=>check({...press,target:'item'})).toThrow('/steps/0')
  expect(()=>check({...press,world:[1,0]})).toThrow('/steps/0/world')
  expect(()=>check(press,{...replay,type:'down'})).toThrow('/steps/1')
})

it('rejects invalid finish planes, directions and destinations before loading',()=>{
  const motion=base.onWin[0].motion!
  const check=(finish:unknown)=>validate('Level',{...base,onWin:[{type:'showSuccess',motion:{...motion,finish}}]})
  const good={axis:'x',line:1,direction:1}
  check(good)
  check({...good,direction:-1,line:3})
  for(const bad of [{axis:'w'},{direction:0},{line:2},{direction:-1},{line:101},{code:'alert()'}]){
    expect(()=>check({...good,...bad})).toThrow('/onWin/0/motion/finish/')
  }
})

describe('M1 authoring',()=>{
  it('matches the executable schema and all seven catalog categories',()=>{
    const all=findCapabilities()
    expect(new Set(all.map(c=>c.category)).size).toBe(7)
    expect(findCapabilities('object','书本').map(c=>c.id)).toEqual(['book'])
    expect(findCapabilities('object','ghost')).toEqual([])
    const definitions = schema.definitions
    for (const name of ['behavior','condition'] as const) {
      const category=name==='behavior'?'behavior':'rule'
      // The predicate envelope carries a separate capability ID. It has no built-in implementation.
      const wrappers = name==='condition' ? ['predicate'] : []
      expect([...findCapabilities(category).map(c=>c.id),...wrappers].sort()).toEqual([...definitions[name].properties.type.enum].sort())
    }
    expect(findCapabilities('object').map(c=>c.id+'@'+c.version).sort())
      .toEqual([...schema.properties.objects.items.properties.prefab.enum].sort())
  })
  it('creates, clones, changes, removes and reloads independently versioned objects',()=>{
    const source = structuredClone(sample) as unknown as Level
    const first = editObjects(source,[{op:'add',object:book}])
    const second = editObjects(first,[
      {op:'clone',id:'item',newId:'other',fields:{position:[2,.2,0]}},
      {op:'update',id:'other',fields:{color:'#102030',tags:['other'],size:[2,.4,1],physics:{mass:3,collider:{shape:'box',size:[1,.2,1]}}}}
    ])
    const copy = second.objects.at(-1)!
    expect(copy).toMatchObject({id:'other',tags:['other'],color:'#102030',size:[2,.4,1],physics:{type:'dynamic',mass:3}})
    expect(copy.behaviors).not.toBe(second.objects[1].behaviors)
    expect(second.objects[1]).toEqual(book)
    expect(source).toEqual(sample)
    const restored = editObjects(JSON.parse(JSON.stringify(second)),[{op:'remove',id:'other'}])
    expect(restored.objects).toEqual(first.objects)
    expect(restored.revision).toBe(source.revision+3)
  })
  it('refuses invalid edits without changing the input',()=>{
    const before = structuredClone(base)
    expect(()=>editObjects(base,[{op:'clone',id:'item',newId:'item'}])).toThrow('E_DUPLICATE')
    expect(()=>editObjects(base,[{op:'update',id:'item',fields:{physics:{mass:-1}}}])).toThrow('/physics/mass')
    expect(()=>editObjects(base,[{op:'clone',id:'item',newId:'other'},{op:'remove',id:'item'}])).toThrow('/winCondition/target')
    expect(()=>editObjects(base,[{op:'remove',id:'missing'}])).toThrow('/edits/0/id')
    expect(base).toEqual(before)
  })
})

it('accepts nested conditions, independent colliders, a wandering click target and no zones',()=>{
  validate('Level', {
    ...base,objects:[book,
      {id:'marker',prefab:'ball@1',tags:['marker'],position:[0,2,0],physics:{type:'kinematic',collider:{shape:'box',size:[1,2,1]}},
        behaviors:[{type:'wander',min:[-1,2,-1],max:[1,2,1],speed:.5},{type:'click',action:'eliminate'}]},
      {id:'switch',prefab:'box@1',position:[-2,0,0],physics:{type:'fixed'},behaviors:[{type:'click',action:'toggle',initial:true}]}
    ],
    winCondition:{type:'all',children:[
      {type:'hold',seconds:.2,child:{type:'all',children:[
        base.winCondition,{type:'angle',target:'item',axis:'y',value:359,tolerance:2},{type:'still',tag:'prop'},
        {type:'compare',target:'item',property:'x',op:'approx',value:1,tolerance:.1}
      ]}},
      {type:'not',child:{type:'compare',target:'switch',property:'on',op:'==',value:true}},
      {type:'any',children:[
        {type:'compare',target:'item',property:'speed',op:'between',value:[0,1]},
        {type:'eliminated',tag:'marker',op:'>=',value:1}
      ]}
    ]}
  })
})

it('switches between single and compound collision shapes when editing a copy',()=>{
  const collider:Spec['physics']['collider'] = {shape:'box',size:[1,.2,1]}
  const first = editObjects(base,[{op:'update',id:'item',fields:{physics:{collider}}}])
  const parts:Spec['physics']['parts']=[
    {shape:'ball',size:[.1,.1,.1],offset:[.1,0,0]},
    {shape:'box',size:[.8,.2,1],offset:[-.1,0,0]}
  ]
  const second = editObjects(first,[{op:'update',id:'item',fields:{physics:{parts}}}])
  expect(second.objects[0].physics.parts).toEqual(parts)
  expect(second.objects[0].physics.collider).toBeUndefined()
  const third = editObjects(second,[{op:'update',id:'item',fields:{physics:{collider}}}])
  expect(third.objects).toEqual(first.objects)
})

const bad: [string,(l:any)=>void,string][] = [
  ['wrong type for boolean state', l=>l.winCondition={type:'compare',target:'item',property:'alive',op:'==',value:1},'/value'],
  ['reading off from a non-switch',l=>l.winCondition={type:'compare',target:'item',property:'on',op:'==',value:false},'/target E_DEPENDENCY'],
  ['reading off from an elimination target',l=>{
    l.objects[0].behaviors=[{type:'click',action:'eliminate'}]
    l.winCondition={type:'compare',target:'item',property:'on',op:'==',value:false}
  },'/target E_DEPENDENCY'],
  ['counting a group without an elimination action',l=>l.winCondition={type:'eliminated',tag:'prop',op:'==',value:0},'/tag E_DEPENDENCY'],
  ['unrelated elimination target',l=>{
    l.objects.push({...l.objects[0],id:'other',tags:['other'],behaviors:[{type:'click',action:'eliminate'}]})
    l.winCondition={type:'eliminated',tag:'prop',op:'==',value:1}
  },'/tag E_DEPENDENCY'],
  ['unknown property',l=>l.winCondition={type:'compare',target:'item',property:'won',op:'==',value:true},'/property'],
  ['coordinate equality',l=>l.winCondition={type:'compare',target:'item',property:'x',op:'==',value:1},'/op'],
  ['reversed interval',l=>l.winCondition={type:'compare',target:'item',property:'speed',op:'between',value:[2,1]},'/value E_RANGE'],
  ['approximation without tolerance',l=>l.winCondition={type:'compare',target:'item',property:'speed',op:'approx',value:2},'/tolerance'],
  ['fractional object count',l=>l.winCondition={type:'eliminated',tag:'prop',op:'==',value:1.5},'/value E_RANGE'],
  ['empty group',l=>l.winCondition={type:'any',children:[]},'/children E_MINITEMS'],
  ['missing nested target',l=>l.winCondition={type:'not',child:{...l.winCondition,target:'ghost'}},'/child/target E_REF'],
  ['unknown rule',l=>l.winCondition={type:'custom',expression:'a > b'},'/type E_ENUM'],
  ['unbounded recursion',l=>{for(let i=0;i<40;i++)l.winCondition={type:'not',child:l.winCondition}},'E_LIMIT'],
  ['drag plus click',l=>l.objects[0].behaviors.push({type:'click',action:'toggle'}),'/2/type E_CONFLICT'],
  ['duplicate drag',l=>l.objects[0].behaviors.push({type:'drag',plane:'XZ'}),'/2/type E_DUPLICATE'],
  ['snap without drag',l=>l.objects[0].behaviors.shift(),'/0/type E_DEPENDENCY'],
  ['wander on dynamic body',l=>l.objects[0].behaviors=[{type:'wander',min:[0,0,0],max:[1,1,1],speed:1}],'/physics/type E_DEPENDENCY'],
  ['bad collider diameter',l=>l.objects[0].physics.collider={shape:'ball',size:[1,2,1]},'/collider/size E_SPHERE'],
  ['empty parts',l=>l.objects[0].physics.parts=[],'/parts E_MINITEMS'],
  ['too many parts',l=>l.objects[0].physics.parts=Array(17).fill({shape:'box',size:[1,1,1],offset:[0,0,0]}),'/parts E_MAXITEMS'],
  ['conflicting colliders',l=>Object.assign(l.objects[0].physics,{collider:{shape:'box',size:[1,1,1]},parts:[{shape:'ball',size:[1,1,1],offset:[0,0,0]}]}),'/parts E_CONFLICT'],
  ['bad part diameter',l=>l.objects[0].physics.parts=[{shape:'ball',size:[1,2,1],offset:[0,0,0]}],'/parts/0/size E_SPHERE'],
  ['missing local offset',l=>l.objects[0].physics.parts=[{shape:'box',size:[1,1,1]}],'/parts/0/offset E_REQUIRED'],
  ['out-of-world spawn',l=>l.objects[0].position[0]=4.1,'/position/0 E_MAXIMUM'],
  ['out-of-world snap',l=>l.objects[0].behaviors[1].position[2]=-4,'/position/2 E_MINIMUM'],
  ['non-boolean axis',l=>l.objects[0].physics.rotations[0]=1,'/rotations/0'],
  ['long animation',l=>l.onWin[0].motion.seconds=5.1,'/seconds E_MAXIMUM'],
  ['missing feedback target',l=>l.onWin[0].motion.target='ghost','/motion/target E_REF']
]
it.each(bad)('rejects %s',(_,mutate,path)=>{
  const level=structuredClone(base)
  mutate(level)
  expect(()=>validate('Level',level)).toThrow(path)
})

it('requires positive clearance guards inside one hold/all, but supports occupied-zone predicates',()=>{
  const zero = sample.winCondition.child.children[2]
  const occupied = {...zero,op:'>',value:0}
  validate('Level',{...sample,winCondition:occupied})
  for (const rule of [
    zero, {...zero,op:'<',value:1}, {type:'not',child:occupied},
    {type:'any',children:[sample.winCondition,zero]},
    {...sample.winCondition,child:{...sample.winCondition.child,type:'any'}},
    {...sample.winCondition,child:{type:'all',children:[zero,zero,zero]}}
  ]) expect(()=>validate('Level',{...sample,winCondition:rule})).toThrow('E_DEPENDENCY')
})
