import {afterEach,expect,it,vi} from 'vitest'
import {selectLevel,showGroup} from './navigation'

const entries=[{id:'lab',revision:2,label:'双球'},{id:'lab',revision:1,label:'单球'}]
const data={schemaVersion:1,defaultKey:'lab@1',entries}
const select=(q='',nav:unknown=data)=>selectLevel(Response.json(nav),new URLSearchParams(q),['gallery','3'])
afterEach(()=>vi.unstubAllGlobals())

it('uses the declared default and order even with legacy embedded metadata',async()=>{
  const {id,v,group}=await select()
  expect([id,v]).toEqual(['lab','1'])
  expect((await select('id=lab&v=2')).v).toBe('2')
  const children:any[]=[]
  const nav={classList:{add:vi.fn()},children,replaceChildren:(...nodes:any[])=>children.push(...nodes)}
  vi.stubGlobal('document',{createElement:()=>({setAttribute:vi.fn(),scrollIntoView:vi.fn()})})
  expect(showGroup(nav as unknown as HTMLElement,group!,id,v,false)).toBe('第 02 关')
  expect(children.map(a=>a.href)).toEqual(['?id=lab&v=2','?id=lab&v=1'])
  expect(children[1].className).toBe('active')
})

it.each(['id=gallery&v=3','id=lab&v=3','id=lab','v=2','id=lab&v=01','id=lab&v=1&v=2'])(
  'rejects an unapproved or ambiguous address %s',async q=>await expect(select(q)).rejects.toThrow(/关卡/))
it.each([{schemaVersion:2},{entries:[]},{defaultKey:'lab@4'},{entries:[...entries,entries[0]]},
  {entries:[...entries,{...entries[0],id:'../x'}]},{entries:[{...entries[1],label:'  '}]},{draft:true}])(
  'rejects malformed navigation %o',async patch=>await expect(select('',{...data,...patch})).rejects.toThrow(/导航/))

it('accepts only the explicit legacy service or missing legacy file and never falls back after selection',async()=>{
  const q=new URLSearchParams()
  for(const response of [new Response(null,{status:404}),new Response(null,{status:204}),
      new Response(null,{headers:{'X-Navigation-Mode':'legacy'}})]){
    expect(await selectLevel(response,q,['gallery','3'])).toEqual({id:'gallery',v:'3'})
    await expect(selectLevel(response,new URLSearchParams('nav=1'))).rejects.toThrow()
    await expect(selectLevel(response,q,undefined,true)).rejects.toThrow()
  }
  for(const response of [new Response(null,{status:404}),new Response(null,{status:204}),new Response(null,{status:410}),new Response('not json'),
    new Response(null,{status:404,headers:{'X-Navigation-Required':'1'}})]){
    await expect(selectLevel(response,q)).rejects.toThrow('导航')
  }
})

it('requires a selected project in standalone author builds',async()=>{
  const legacy=()=>new Response(null,{headers:{'X-Navigation-Mode':'legacy'}})
  const empty=new URLSearchParams()
  expect((await selectLevel(legacy(),empty)).id).toBe('lab')
  vi.stubGlobal('__AUTHOR_KIT__',true)
  await expect(selectLevel(legacy(),empty)).rejects.toThrow('关卡地址无效')
  const entry={id:'item',revision:2,label:'item'}
  const nav=Response.json({schemaVersion:1,defaultKey:'item@2',entries:[entry]})
  expect(await selectLevel(nav,empty)).toMatchObject({id:'item',v:'2'})
})
