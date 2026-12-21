import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {schema} from '../contracts/art.ts'
import {permitted} from './author-channel.mjs'

const read=name=>readFileSync(name,'utf8').replaceAll('\r\n','\n')
const guides={
  'AUTHOR.md':read('contracts/AUTHOR.md'),
  'DELIVERY.md':read('tools/TASK-DELIVERY.md'),
  'LAYOUT.md':read('tools/LAYOUT.md'),
  'INPUT.md':read('tools/INPUT.md')
}
const text=Object.values(guides).join('\n')

it('resolves public guide links in the issued kit, not in a development checkout',()=>{
  for(const [,file] of text.matchAll(/\]\(([^)]+)\)/g))expect(Object.hasOwn(guides,file),file).toBe(true)
  for(const [,name] of text.matchAll(/contracts\/(\w+\.schema\.json)/g)){
    expect(JSON.parse(read('contracts/'+name)).title).toBe(name.split('.')[0])
  }
  expect(text).not.toMatch(/catalog\/plan\.json|production\/levels|sources\/|npm run|tools\/workshop|\b(?:gallery|lab)@\d/)
})

// Detect accidentally pasted answer-shaped examples. A separate material review
// still checks the meaning of prose, task inputs and source assets.
it('keeps worked solutions, assertions and placement lists out of the guides',()=>{
  expect(text).not.toMatch(/"(steps|placements|constraints|winCondition|expected|raw|world)"\s*:/)
  expect(text).not.toMatch(/"type"\s*:\s*"(click|down|move|up|wait)"/)
  const examples=[...text.matchAll(/~~~json\n(.*?)\n~~~/gs)].map(m=>JSON.parse(m[1]))
  expect(examples).toEqual([{op:'read',path:'public/task.json'},{op:'run',args:['preflight']}])
})

it('covers the actual nested art protocol in the distributed model guide',()=>{
  const model=guides['LAYOUT.md']
  function verify(node){
    for(const [field,sub] of Object.entries(node.properties??{})){
      expect(model).toContain('`'+field+'`')
      verify(sub)
    }
    for(const value of node.enum??[])expect(model).toContain('`'+value+'`')
    if(node.items)verify(node.items)
  }
  verify(schema)
  expect(model).toContain('selfcheck/choose.json')
  expect(model).toContain('data/models/<sha256>.glb')
})

it('matches the documented arguments to the restricted author command set',()=>{
  const task={key:'probe@1',task:'probe'},dir='data/levels/probe/1'
  const seen=new Set()
  for(const [,line] of text.matchAll(/node "?\$run"? ([^`\n|]+)/g)){
    const args=line.trim().replaceAll('"','').replaceAll('$dir',dir)
      .replaceAll('$key',task.key).replaceAll('$taskId',task.task).split(/ +/)
    expect(permitted(args,task,dir),line).toBe(args[0]!=='preview')
    seen.add(args[0])
  }
  expect([...seen].sort()).toEqual('author check choose compose cover diagnose draft init layout preflight preview recheck refresh usage validate'.split(' '))
})
