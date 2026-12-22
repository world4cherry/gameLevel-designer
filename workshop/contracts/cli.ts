declare const __AUTHOR_KIT__:boolean
import { readFileSync } from 'node:fs'
import { validate, validateCaseReport, ContractError } from './validate'

const [name, file, context, cases] = process.argv.slice(2)
function load(path: string, protocol: string) {
  try { return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) }
  catch (cause) { throw new ContractError(protocol, '/', 'E_FILE', `${path}: ${cause}`) }
}
try {
  if (!name || !file) throw new ContractError(name ?? 'CLI', '/', 'E_USAGE', (typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'node contracts/cli.mjs <protocol> <file.json> [level.json]':'tsx contracts/cli.ts <protocol> <file.json> [level.json]'))
  const data = load(file, name)
  const level = context ? load(context, 'Level') : undefined
  if (name === 'Report' && cases) validateCaseReport(data, level, load(cases, 'Acceptance'))
  else validate(name, data, level)
  console.log(`${name} OK ${file}`)
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
}
