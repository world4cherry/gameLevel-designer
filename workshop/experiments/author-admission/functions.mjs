// Run once against the verified, freshly extracted distribution. Keep each response independent.
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const api = await import(pathToFileURL(resolve('runtime/contracts/author.mjs')).href)
const calls = JSON.parse(readFileSync(0, 'utf8'))
const allowed = new Set(['findCapabilities', 'searchCapabilities', 'inspectCombination', 'capabilityReferences'])
const responses = calls.map(({fn, args}) => {
  if (!allowed.has(fn) || typeof api[fn] !== 'function') throw Error('Missing API ' + fn)
  try {
    return {value: api[fn](...args)}
  } catch (err) {
    return {error: err.message}
  }
})
process.stdout.write(JSON.stringify(responses))

