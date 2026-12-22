import {it,expect} from 'vitest'
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createReview} from './review'

function fixture(home:string,mode:'演练'|'正式'='演练'){
  const version={zip:'archive',players:{release:'a',observe:'b'},version:'candidate'}
  const sample={id:'table',version:1}
  const object={id:'desk',sampleHash:'s',specimenHash:'geometry',fingerprint:'one'}
  const value={proof:'sample-proof',quality:{objects:[object],issues:[] as any[],checks:[],status:'review'},
    submission:{hash:'data'},plan:{stage:'sample',samples:[sample],instances:[{id:'desk',sample:'table'}]},
    manifest:{views:[]}}
  const open=()=>createReview(home,mode,'desk@1',version,()=>value as any)
  const session=open()
  function request(action='confirm'){
    return {target:'desk',action,proof:value.proof,seq:session.state().seq,reviewer:'复核',note:'核对四脚'}
  }
  return {value,object,session,open,request,version}
}

it('uses the latest actual proof and refuses an obsolete page or a second write',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-review-'))
  const {value,object,session,request,open}=fixture(tmp.path)
  const page=request()
  expect(session.decide(page).complete).toBe(true)
  expect(()=>session.decide(page)).toThrow(/变化/)
  expect(open().state().history).toHaveLength(1)
  value.proof='changed'
  expect(open().state().rows[0].status).toBe('单件已核，场景待审')
  expect(open().state().complete).toBe(false)
  object.fingerprint='two'
  expect(open().state().rows[0].status).toBe('变更待复核')
  expect(()=>session.decide({...request(),proof:page.proof})).toThrow(/变化/)
  expect(()=>session.decide({...request(),note:' '})).toThrow(/依据/)
  session.decide(request('return'))
  value.proof=page.proof
  expect(session.state().complete).toBe(false)
  expect(session.state().history).toHaveLength(2)
})

it('keeps instance decisions separate from sample confirmation and invalidates them on return',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-return-'))
  const {value,object,session,request,version}=fixture(tmp.path,'正式')
  const instance=()=>{value.plan.stage='instance';value.proof='instance'}
  instance()
  expect(()=>session.decide(request())).toThrow(/不能确认/)
  value.plan.stage='sample';value.proof='sample'
  session.decide(request())
  instance()
  expect(session.decide(request()).eligible).toBe(true)
  object.sampleHash='new-definition'
  expect(session.state().eligible).toBe(false)
  object.sampleHash='s'
  object.specimenHash='changed-shape'
  expect(session.state().rows[0].blocked).toBe(true)
  object.specimenHash='geometry'
  version.zip='other-build'
  expect(session.state().rows[0].blocked).toBe(true)
  version.zip='archive'
  const unrelated=createReview(tmp.path,'正式','different@1',version,()=>value as any)
  expect(unrelated.state().rows[0].blocked).toBe(true)
  version.players.release='new'
  expect(session.state().eligible).toBe(false)
  version.players.release='a'
  value.plan.stage='sample';value.proof='sample'
  session.decide(request('return'))
  instance()
  expect(session.state().eligible).toBe(false)
  expect(session.state().rows[0].blocked).toBe(true)
})

it('blocks hard defects, ignores author approval and cannot promote rehearsal or miss missing objects',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-defect-'))
  const {value,session,request}=fixture(tmp.path)
  value.quality.issues.push({id:'desk',code:'contact',status:'fail'})
  expect(()=>session.decide({...request(),approved:true})).toThrow(/不能确认/)
  value.quality.issues=[]
  session.decide(request())
  value.plan.stage='instance';value.proof='instance'
  const done=session.decide(request())
  expect(done.complete).toBe(true)
  expect(done.eligible).toBe(false)
  value.quality.objects.push({id:'extra',sampleHash:'none',specimenHash:'extra',fingerprint:'other'})
  expect(session.state().missing).toEqual(['extra'])
  const path=join(tmp.path,'00000001.json')
  const first=JSON.parse(readFileSync(path,'utf8'))
  writeFileSync(path,JSON.stringify({...first,note:'changed'}))
  expect(()=>session.state()).toThrow(/记录/)
})
