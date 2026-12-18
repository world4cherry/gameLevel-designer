import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { validate, validateCaseReport } from './validate'
import level from './examples/level.json'
import solution from './examples/solution.json'
import acceptance from './examples/acceptance.json'
import report from './examples/report.json'
import registry from './registry.json'

const samples: [string, any, string, unknown][] = [
  ['Level', level, 'seed', -1],
  ['Capability', registry[0], 'version', 0],
  ['Solution', solution, 'timeoutMs', -1],
  ['Acceptance', acceptance, 'cases', []],
  ['Report', report, 'buildHash', 'bad']
]
for (const [name, data, field, bad] of samples) {
  describe(name, () => {
    it('accepts fixture without changing it', () => {
      const before = structuredClone(data)
      validate(name, data, level)
      expect(data).toEqual(before)
    })
    it(`rejects invalid /${field}`, () => {
      expect(() => validate(name, {...data,[field]:bad}, level)).toThrow(new RegExp(`${name} /${field} E_`))
    })
    it('rejects unknown major version with migration advice', () => {
      expect(() => validate(name, {...data,schemaVersion:2}, level)).toThrow(new RegExp(`${name} /schemaVersion E_VERSION.*迁移`))
    })
  })
}

it('validates the exact §5 example, not a corrected variant', () => {
  const doc = new URL('../../01-产品需求.md', import.meta.url)
  // The isolated workshop distribution includes a verbatim local fixture.
  const sample = readFileSync(new URL('./examples/level.json', import.meta.url), 'utf8').replace(/\r/g, '')
  if (existsSync(doc)) {
    const source = readFileSync(doc, 'utf8').replace(/\r/g, '')
    expect(source.split('## 5.')[1].split('```json\n')[1].split('```')[0]).toEqual(sample)
  }
  validate('Level', JSON.parse(sample))
})
it('validates registry as a closed set', () => {
  validate('Capability', registry)
  expect(() => validate('Capability', registry.slice(1))).toThrow('Capability /0/requires/0 E_REF')
  expect(() => validate('Capability', [...registry,registry[0]])).toThrow('E_DUPLICATE')
  expect(() => validate('Capability', [{...registry[0],requires:['railway@1']},...registry.slice(1)])).toThrow('E_CYCLE')
})
const invalidLevels: [string, (l:any) => void, string][] = [
  ['duplicate ID', l => l.objects.push(l.objects[0]), '/objects/1/id E_DUPLICATE'],
  ['cross-kind duplicate', l => l.zones[0].id='rock1', '/zones/0/id E_DUPLICATE'],
  ['unknown prefab', l => l.objects[0].prefab='ghost@1', '/prefab E_ENUM'],
  ['unknown behavior', l => l.objects[0].behaviors[0].type='warp', '/type E_CONST'],
  ['unknown builtin version', l => l.winCondition.version=2, '/version E_CONST'],
  ['physics dependency', l => l.objects[0].physics.type='fixed', '/physics/type E_DEPENDENCY'],
  ['NaN position', l => l.objects[0].position[0]=NaN, '/position/0 E_TYPE'],
  ['invalid mass', l => l.objects[0].physics.mass=0, '/physics/mass E_MINIMUM'],
  ['bad size', l => l.objects[0].size=[1,2,1], '/size E_SPHERE'],
  ['empty tag', l => l.objects[0].tags=[], '/0/tag E_TARGET'],
  ['different target set', l => l.winCondition.child.children[1].tag='other', '/1/tag E_TARGET'],
  ['missing zone', l => l.winCondition.child.children[2].zone='no', '/2/zone E_REF'],
  ['missing guard', l => l.winCondition.child.children.shift(), '/children E_MINITEMS'],
  ['disabled guard', l => l.winCondition.child.children[0].requirePresent=false, '/requirePresent E_CONST'],
  ['script property', l => l.objects[0].script='throw new Error()', '/script E_ADDITIONALPROPERTIES'],
  ['script string', l => l.objects[0].tags.push('alert(1)'), '/tags/1 E_PATTERN']
]
it.each(invalidLevels)('Level rejects %s', (_, mutate, path) => {
  const l = structuredClone(level)
  mutate(l)
  expect(() => validate('Level', l)).toThrow(path)
})
it('rejects stale revision, seed or ID', () => {
  for (const [name,data] of samples.slice(2)) {
    for (const field of ['levelId','seed','revision']) {
      const wrong = field === 'levelId' ? 'other' : 4
      expect(() => validate(name, {...data,[field]:wrong}, level)).toThrow(`/${field} E_REF`)
    }
    expect(() => validate(name, data)).toThrow('E_CONTEXT')
  }
})
it('forbids dangling input, script actions, invalid pointer order and mixed locations', () => {
  const [first,...rest] = solution.steps
  for (const patch of [{target:'missing'},{type:'eval'},{type:'move'},{x:1,y:1}]) {
    expect(() => validate('Solution', {...solution,steps:[{...first,...patch},...rest]},level)).toThrow('Solution /steps/0')
  }
  const c = {...acceptance.cases[0],steps:[{...first,target:'missing'}]}
  expect(() => validate('Acceptance', {...acceptance,cases:[c]},level)).toThrow('/cases/0/steps/0/target E_REF')
})
it('separates assertion sources and rejects duplicate cases', () => {
  const c = acceptance.cases[0]
  expect(() => validate('Acceptance', {...acceptance,cases:[c,c]},level)).toThrow('E_DUPLICATE')
  expect(() => validate('Acceptance', {...acceptance,cases:[c,{...c,id:'other',source:'independent'}]},level)).toThrow('E_SOURCE')
})
it('does not turn structural validation into approval', () => {
  validateCaseReport(report, level, acceptance)
  expect(() => validateCaseReport({...report,caseId:'missing'},level,acceptance)).toThrow('/caseId E_REF')
  expect(() => validate('Report', {...report,signed:true},level)).toThrow('/signed E_ADDITIONALPROPERTIES')
  expect(() => validate('Report', {...report,result:'通过',errorCode:null},level)).toThrow('/evidence E_MINITEMS')
  expect(() => validate('Report', {...report,result:'失败',errorCode:null},level)).toThrow('/errorCode E_TYPE')
  expect(() => validate('Report', {...report,input:[{hitId:'missing'}]},level)).toThrow('/input/0/hitId E_REF')
})
