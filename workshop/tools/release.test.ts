import {it,expect} from 'vitest'
import {prepareRange} from './release'
import {checkSets,digest,makeMatrix,requiredMatrix,checkReceipt,receiptKeys,type Approval} from './approval'
import input from './review-scope.json'
import policy from './review-policy.json'

const scope={...input,schemaVersion:1 as const}
const levels='../production/levels'
it('E04 swaps one existing entry without revising its siblings or following legacy art links',()=>{
  const current=prepareRange(scope,policy,levels)
  const only=prepareRange({...scope,entries:scope.entries.slice(0,1)},{'L01@6':policy['L01@6']},levels)
  expect(only.nav.entries.map(e=>e.id)).toEqual(['L01'])
  expect(only.members[0]).toEqual(current.members[0])
  const {'L01@6':first,...rest}=policy
  const old=prepareRange({...scope,entries:[{key:'L01@4',parent:null},...scope.entries.slice(1)],defaultKey:'L01@4'},
    {...rest,'L01@4':{random:false,negative:['missing-mug','wrong-outline','held-mug']}},levels)
  expect(old.members.slice(1)).toEqual(current.members.slice(1))
  expect(old.nav.entries.map(e=>e.revision)).toEqual([4,6,6])
  expect(prepareRange(scope,policy,levels).nav).toEqual(current.nav)
  expect(()=>prepareRange({...scope,entries:[]},policy,levels)).toThrow('E_SCOPE')
  expect(()=>prepareRange({...scope,defaultKey:'L02@4'},policy,levels)).toThrow('E_SCOPE')
  expect(()=>prepareRange({...scope,entries:[scope.entries[0],scope.entries[0],scope.entries[2]]},policy,levels)).toThrow('E_SCOPE')
  expect(()=>prepareRange(scope,{...rest,'L01@6':{...first,negative:first.negative.slice(1)}},levels)).toThrow('E_MATRIX')
  expect(()=>prepareRange(scope,{...policy,'L03@6':{...policy['L03@6'],random:false}},levels)).toThrow('E_MATRIX')
})
it('E06 detects substitutions even when cardinality is unchanged',()=>{
  const {members}=prepareRange(scope,policy,levels)
  const matrix=makeMatrix(members)
  expect(matrix).toHaveLength(41)
  const wanted=matrix.map(digest)
  for(const change of [{seed:9},{mode:'pen'},{offset:5},{repeat:4},{viewport:'other'},{caseId:'other'}]){
    const actual=[digest({...matrix[0],...change}),...wanted.slice(1)]
    expect(()=>checkSets(wanted,actual)).toThrow('E_COVERAGE')
  }
  for(const actual of [[],wanted.slice(0,-1),[wanted[1],...wanted.slice(1)]]){
    expect(()=>checkSets(wanted,actual)).toThrow('E_COVERAGE')
  }
  expect(()=>checkSets([],[])).toThrow()
  const a={members,matrix,matrixHash:digest(matrix),rangeHash:digest(members)} as Approval
  expect(requiredMatrix(a)).toHaveLength(41)
  const run='suite-1797741720228-test',indexHash=digest(run),approval=digest(a),planHash=digest('plan')
  const seal={approval,privateKeys:[digest('private')],created:'2026-01-01T00:00:00Z',planHash}
  const pass=(token:string)=>({token,result:'通过'})
  const r={qaRun:'session',run,indexHash,approval,planHash,checks:receiptKeys(a).map(pass),extra:seal.privateKeys.map(pass)}
  checkReceipt(approval,a,seal,r,run,indexHash)
  for(const fail of [{run:'old'},{qaRun:run},{indexHash:planHash},{extra:[]},{checks:r.checks.slice(1)}])
    expect(()=>checkReceipt(approval,a,seal,{...r,...fail},run,indexHash)).toThrow()
  expect(()=>checkReceipt(approval,a,{...seal,created:'2099-01-01T00:00:00Z'},r,run,indexHash)).toThrow()
})
