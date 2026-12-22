// Run the pinned receiver's scheduler, never code from a submitted packet.
// An older scheduler might ignore holds. Refuse such receivers before writing.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

const [holds,...args]=process.argv.slice(2)
const script=resolve('tools/batch.mjs')
if(!readFileSync(script).equals(readFileSync(new URL('../../tools/batch.mjs',import.meta.url))))
  throw Error('E_BATCH_VERSION')
const {batchCLI}=await import(pathToFileURL(script))
const report=batchCLI(args,process.cwd(),JSON.parse(holds))
process.stdout.write(JSON.stringify(report))
