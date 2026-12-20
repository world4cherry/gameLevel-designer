import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { capabilities, capabilityReferences, ContractError, validate } from './validate'
export {capabilityReferences}
import type { Level, Spec } from '../engine/types'

export function findCapabilities(category = '*', term = '') {
  const word = term.trim().toLowerCase()
  const exact=/^[\w.-]+@\d+$/.test(word)
  const matches=capabilities().filter(c => (category === '*' || c.category === category) &&
    (exact ? `${c.id}@${c.version}`===term.trim()
      : `${c.id}@${c.version} ${c.description}`.toLowerCase().includes(word)))
  if(exact&&!matches.length)throw new ContractError('Capability','/id','E_CAPABILITY',
    `${category} ${term} 未装配，请按类别查询当前可用 ID 和主版本`)
  return matches
}

type Fields = Partial<Omit<Spec, 'id' | 'physics'>> & {physics?: Partial<Spec['physics']>}
export type Edit =
  | {op:'add', object:Spec}
  | {op:'clone', id:string, newId:string, fields?:Fields}
  | {op:'update', id:string, fields:Fields}
  | {op:'remove', id:string}

function error(path:string, message:string):never {
  throw new ContractError('Level', path, 'E_EDIT', message)
}
const record = (v:unknown) => !!v && typeof v === 'object' && !Array.isArray(v)

/** Apply the entire batch to a copy. References and selectors are checked before it can be saved. */
export function editObjects(source:Level, edits:Edit[]):Level {
  validate('Level', source)
  if (!Array.isArray(edits) || !edits.length) error('/edits', 'expected a non-empty list')
  const next = structuredClone(source)
  next.revision++
  edits.forEach((e, i) => {
    const path = '/edits/' + i
    if (!record(e)) error(path, 'expected an object')
    const allowed = {
      add:['op','object'], clone:['op','id','newId','fields'], update:['op','id','fields'], remove:['op','id']
    }
    if (typeof e.op!=='string' || !Object.hasOwn(allowed, e.op)) error(path+'/op', 'unknown operation')
    for (const field of Object.keys(e)) {
      if (!allowed[e.op].includes(field)) error(path+'/'+field, 'unknown edit field')
    }
    if (e.op === 'add') {
      if (!record(e.object)) error(path+'/object', 'expected a complete object')
      next.objects.push(structuredClone(e.object))
      return
    }
    const index = next.objects.findIndex(o => o.id === e.id)
    if (index < 0) error(path+'/id', 'unknown object ' + e.id)
    if (e.op === 'remove') {
      next.objects.splice(index, 1)
      return
    }
    const fields = e.op === 'clone' && e.fields === undefined ? {} : e.fields!
    if (!record(fields) || Object.hasOwn(fields,'id') ||
        ('physics' in fields && !record(fields.physics))) error(path+'/fields', 'expected overrides without ID')
    const old = next.objects[index]
    const object = structuredClone({...old, ...fields, physics:{...old.physics, ...fields.physics}})
    if (fields.physics?.parts && !fields.physics.collider) delete object.physics.collider
    if (fields.physics?.collider && !fields.physics.parts) delete object.physics.parts
    if (e.op === 'clone') next.objects.push({...object, id:e.newId})
    else next.objects[index] = object
  })
  validate('Level', next)
  return next
}

// A07 also bundles the exported edit functions into the workshop entry point.
// Only the standalone author command owns argv in that case.
if (/\/author\.(ts|mjs|js)$/.test(import.meta.url) && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [op, a, b, out] = process.argv.slice(2)
    const json = (file:string) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    if (op === 'list') console.log(JSON.stringify(findCapabilities(a,b),null,2))
    else if(op==='refs' && a)console.log(JSON.stringify(capabilityReferences(json(a)),null,2))
    else if (op === 'edit' && a && b && out) {
      const result = editObjects(json(a), json(b))
      writeFileSync(out, JSON.stringify(result,null,2)+'\n', {flag:'wx'})
      console.log(JSON.stringify({id:result.id, revision:result.revision, out}))
    } else error('/', 'author.ts list [category] [term] | refs level.json | edit level.json edits.json new-level.json')
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  }
}
