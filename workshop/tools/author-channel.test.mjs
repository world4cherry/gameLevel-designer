import {it,expect,afterEach} from 'vitest'
import {mkdtempSync,mkdirSync,writeFileSync,linkSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {handler,permitted} from './author-channel.mjs'

const roots=[]
const task={key:'probe@7',task:'probe',issuedAt:'2000-01-01T00:00:00Z',expiresAt:'2100-01-01T00:00:00Z'}
const dir='data/levels/probe/7'
afterEach(()=>{for(const path of roots.splice(0))rmSync(path,{recursive:true,force:true})})
function fixture(){
  const root=mkdtempSync(resolve(tmpdir(),'通道 试验-'))
  roots.push(root)
  for(const sub of ['public/parent/levels/probe/6','public/catalog','selfcheck','evidence',dir])
    mkdirSync(resolve(root,sub),{recursive:true})
  for(const sub of ['public/DELIVERY.md','public/parent/levels/probe/6/solution.json','public/catalog/plan.json','public/author-run.mjs'])
    writeFileSync(resolve(root,sub),'marker')
  const open=opts=>handler(resolve(root,'public'),root,{...task,...opts})
  return {root,open,call:open()}
}

it('only exposes authorized parent and current kit instructions',()=>{
  const {call,open}=fixture()
  expect(call({op:'list',path:'public'}).entries).toEqual(['DELIVERY.md','catalog'])
  expect(call({op:'read',path:'public/DELIVERY.md'}).text).toBe('marker')
  const parent={op:'read',path:'public/parent/levels/probe/6/solution.json'}
  expect(()=>call(parent)).toThrow('E_PATH')
  expect(open({parent:{key:'probe@6'}})(parent).text).toBe('marker')
  expect(()=>open({parent:{key:'probe@5'}})(parent)).toThrow('E_PATH')
  for(const path of ['public/catalog/plan.json','public/author-run.mjs','public/../marker.json','other/test.json',
    '/other/test.json','selfcheck/../../test.json','public//DELIVERY.md','public/..\\other\\test.json'])
    expect(()=>call({op:'read',path})).toThrow('E_PATH')
})
it('preserves tool outputs and rejects multiple links and stale identities',()=>{
  const {call,root,open}=fixture()
  const write=path=>call({op:'write',path,value:{neutral:true}})
  write('selfcheck/design.json')
  expect(JSON.parse(call({op:'read',path:'selfcheck/design.json'}).text)).toEqual({neutral:true})
  for(const path of ['selfcheck/command.json','selfcheck/a/result.json','evidence/test.json','data/repair.json',
    'data/levels/probe/6/level.json',dir+'/art.json','public/task.json'])expect(()=>write(path)).toThrow('E_WRITE')
  const src=resolve(root,'public/DELIVERY.md')
  linkSync(src,resolve(root,'selfcheck/choose.json'))
  expect(()=>write('selfcheck/choose.json')).toThrow('E_PATH')
  expect(readFileSync(src,'utf8')).toBe('marker')
  expect(()=>open({expiresAt:'2000-01-01T01:00:00Z'})({op:'list',path:'data'})).toThrow('E_EXPIRED')
})
it('limits child invocations to public commands and fixed task paths',()=>{
  for(const args of [['preflight'],['init'],['check',task.key,task.task],['compose',dir,'--check'],
    ['author','assess','selfcheck/design.json'],['validate','Level',dir+'/level.json']])
    expect(permitted(args,task,dir)).toBe(true)
  const {call}=fixture()
  for(const args of [['preview',task.key],['source','lab@1'],['check',task.key,'other'],['usage','other@1'],
    ['compose','/other'],['author','edit','other.json'],['validate','Level','public/kit.json'],
    ['choose','../other.json'],['preflight','--bad'],['preflight',false],['node'],['bash']])
    expect(()=>call({op:'run',args})).toThrow('E_COMMAND')
  expect(()=>call({op:'run',args:['init'],stdin:'data'})).toThrow('E_REQUEST')
  expect(()=>call({op:'close',more:true})).toThrow('E_REQUEST')
})
it('images must be tool-generated and in the image channel',()=>{
  const {call,root}=fixture()
  const path='evidence/marker.png'
  writeFileSync(resolve(root,path),'marker')
  expect(()=>call({op:'read',path})).toThrow('E_IMAGE')
  expect(()=>call({op:'image',path})).toThrow('E_IMAGE')
  expect(()=>call({op:'write',path,value:{}})).toThrow('E_WRITE')
})
