import Ajv from 'ajv'
import Level from './Level.schema.json'
import Capability from './Capability.schema.json'
import Solution from './Solution.schema.json'
import Acceptance from './Acceptance.schema.json'
import Report from './Report.schema.json'
import registry from './registry.json'

const ajv = new Ajv({ schemas: [Solution, Level, Capability, Acceptance, Report], ownProperties: true })
const checkers = new Map([Solution, Level, Capability, Acceptance, Report].map(s => [s.title, ajv.getSchema(s.$id)!]))

export class ContractError extends Error {
  constructor(readonly protocol: string, readonly path: string, readonly code: string, detail: string) {
    super(`${protocol} ${path || '/'} ${code}: ${detail}`)
  }
}
function fail(name: string, path: string, code: string, detail: string): never {
  throw new ContractError(name, path, code, detail)
}
function shape(name: string, data: any, prefix = '') {
  const check = checkers.get(name)
  if (!check) fail(name, '/', 'E_PROTOCOL', 'unknown protocol')
  if (data?.schemaVersion !== undefined && data.schemaVersion !== 1) {
    fail(name, prefix + '/schemaVersion', 'E_VERSION', '未知主版本；请先迁移至 schemaVersion 1，再校验')
  }
  if (!check(data)) {
    const err = check.errors![0]!
    const field = err.params.missingProperty ?? err.params.additionalProperty
    const tail = field == null ? '' : '/' + String(field).replace(/~/g, '~0').replace(/\//g, '~1')
    fail(name, prefix + err.instancePath + tail, 'E_' + err.keyword.toUpperCase(), err.message ?? 'invalid')
  }
}

const key = (c: any) => `${c.id}@${c.version}`
const builtin = new Map(registry.map(c => [key(c), c]))
function catalog(rows: any[], single = false) {
  if (!rows.length) fail('Capability', '/', 'E_EMPTY', 'empty registry')
  const entries = new Map<string, any>(single ? builtin : [])
  const path = (i: number) => single ? '' : '/' + i
  rows.forEach((c, i) => {
    shape('Capability', c, path(i))
    if (!single && entries.has(key(c))) fail('Capability', path(i) + '/id', 'E_DUPLICATE', key(c))
    entries.set(key(c), c)
  })
  rows.forEach((c, i) => {
    for (const rel of ['requires', 'conflicts']) {
      c[rel].forEach((ref: string, j: number) => {
        const at = path(i) + '/' + rel + '/' + j
        if (!entries.has(ref)) fail('Capability', at, 'E_REF', ref)
        if (ref === key(c) || (rel === 'requires' && c.conflicts.includes(ref))) fail('Capability', at, 'E_CONFLICT', ref)
      })
    }
    const closure = new Set<string>()
    const stack = new Set<string>()
    function visit(ref: string) {
      if (stack.has(ref)) fail('Capability', path(i) + '/requires', 'E_CYCLE', ref)
      if (closure.has(ref)) return
      stack.add(ref)
      entries.get(ref)?.requires.forEach(visit)
      stack.delete(ref)
      closure.add(ref)
    }
    visit(key(c))
    for (const ref of closure) {
      if (entries.get(ref)?.conflicts.some((x: string) => closure.has(x))) fail('Capability', path(i) + '/requires', 'E_CONFLICT', ref)
    }
  })
}
catalog(registry)

function levelRefs(data: any) {
  const used = new Set<string>()
  function use(ref: string, category: string, path: string) {
    const entry = builtin.get(ref)
    if (!entry || entry.category !== category) fail('Level', path, 'E_CAPABILITY', ref)
    if (used.has(ref)) return
    for (const prev of used) {
      if ((entry.conflicts as string[]).includes(prev) || (builtin.get(prev)!.conflicts as string[]).includes(ref)) fail('Level', path, 'E_CONFLICT', ref)
    }
    used.add(ref)
    for (const dep of entry.requires) use(dep, builtin.get(dep)!.category, path)
  }
  function component(c: any, category: string, path: string) {
    use(`${c.type}@${c.version ?? 1}`, category, path + '/type')
  }
  use(data.scene.template, 'scene', '/scene/template')
  const ids = new Set<string>()
  for (const group of ['objects', 'zones']) {
    data[group].forEach((o: any, i: number) => {
      const path = `/${group}/${i}`
      if (ids.has(o.id)) fail('Level', path + '/id', 'E_DUPLICATE', o.id)
      ids.add(o.id)
      if (group === 'zones') return
      use(o.prefab, 'object', path + '/prefab')
      if (builtin.get(o.prefab)?.geometry?.collider === 'ball' && o.size?.some((v: number) => v !== o.size[0])) fail('Level', path + '/size', 'E_SPHERE', 'equal diameters required')
      o.behaviors?.forEach((b: any, j: number) => {
        component(b, 'behavior', `${path}/behaviors/${j}`)
        if (o.physics.type === 'fixed') fail('Level', path + '/physics/type', 'E_DEPENDENCY', 'fixed body cannot drag')
      })
    })
  }
  const hold = data.winCondition
  component(hold, 'rule', '/winCondition')
  component(hold.child, 'rule', '/winCondition/child')
  const rules = hold.child.children
  const base = '/winCondition/child/children/'
  rules.forEach((c: any, i: number) => {
    component(c, 'rule', base + i)
    if (c.tag !== rules[0].tag || !data.objects.some((o: any) => o.tags?.includes(c.tag))) fail('Level', base + i + '/tag', 'E_TARGET', c.tag)
  })
  if (!data.zones.some((z: any) => z.id === rules[2].zone)) fail('Level', base + '2/zone', 'E_REF', rules[2].zone)
  component(data.onWin[0], 'feedback', '/onWin/0')
}

/** Only case-based runs have an Acceptance document; solution and fault-injection runs use runner IDs. */
export function validateCaseReport(report: any, level: any, acceptance: any): void {
  validate('Acceptance', acceptance, level)
  validate('Report', report, level)
  if (!acceptance.cases.some((c: any) => c.id === report.caseId)) {
    fail('Report', '/caseId', 'E_REF', 'case not found in Acceptance')
  }
}

/** Schema defaults are annotations. Never rewrite input, load remote schemas or run user code. */
export function validate(name: string, data: any, level?: any): void {
  if (name === 'Capability') return Array.isArray(data) ? catalog(data) : catalog([data], true)
  shape(name, data)
  if (name === 'Level') return levelRefs(data)
  if (!level) fail(name, '/levelId', 'E_CONTEXT', 'provide the Level document')
  validate('Level', level)
  for (const field of ['levelId', 'revision', 'seed']) {
    if (data[field] !== level[field === 'levelId' ? 'id' : field]) fail(name, '/' + field, 'E_REF', 'Level mismatch')
  }
  const objects = new Set(level.objects.map((o: any) => o.id))
  function steps(items: any[], base: string) {
    let pressed = false
    items.forEach((step, i) => {
      const path = `${base}/${i}`
      if (step.target != null && !objects.has(step.target)) fail(name, path + '/target', 'E_REF', step.target)
      if (step.type === 'wait') return
      if (pressed !== ['move', 'up'].includes(step.type)) fail(name, path + '/type', 'E_SEQUENCE', step.type)
      pressed = step.type === 'down' || step.type === 'move'
    })
    if (pressed && name === 'Solution') fail(name, base, 'E_SEQUENCE', 'missing up')
  }
  if (name === 'Solution') steps(data.steps, '/steps')
  if (name === 'Acceptance') {
    const seen = new Set<string>()
    data.cases.forEach((c: any, i: number) => {
      if (seen.has(c.id)) fail(name, `/cases/${i}/id`, 'E_DUPLICATE', c.id)
      if (c.source !== data.cases[0].source) fail(name, `/cases/${i}/source`, 'E_SOURCE', 'separate independent and author cases')
      seen.add(c.id)
      steps(c.steps, `/cases/${i}/steps`)
    })
  }
  if (name === 'Report') {
    data.input.forEach((step: any, i: number) => {
      for (const field of ['target', 'hitId']) {
        if (step[field] != null && !objects.has(step[field])) fail(name, `/input/${i}/${field}`, 'E_REF', String(step[field]))
      }
    })
  }
}
