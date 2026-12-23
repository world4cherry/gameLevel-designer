// Do not allow a probe-only result to stand in for the full System capture.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {windowFrom,guard} from './rt-power.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const eq=assert.deepEqual
export function powerProof(root,logs,dir,pin,read=readFileSync,list=readdirSync){
  const script=sha(readFileSync(new URL('./rt-power.mjs',import.meta.url)))
  const collector=sha(readFileSync(new URL('./rt-power-events.ps1',import.meta.url)))
  const receipts=[]
  function get(mode,status){
    const prefix=join(dir,'power-'+mode)
    const raw=read(join(prefix,'result.json')),receipt=JSON.parse(raw)
    eq([receipt.mode,receipt.status,receipt.pin,receipt.script,receipt.collector],[mode,status,pin,script,collector])
    const bytes=read(join(prefix,'system.json'))
    eq(sha(bytes),receipt.capture)
    receipts.push(sha(raw))
    return [receipt,JSON.parse(bytes)]
  }
  const [before,head]=get('before','armed'),[after,tail]=get('after','passed')
  eq(before.capture,after.before)
  const files={}
  const window=windowFrom(root,logs,files,read,list)
  eq(window.pin,pin)
  eq(window,after.window)
  // The job ledger can grow after capture. Verify the original prefix byte
  // for byte and re-derive the window above from the complete live ledger.
  const ledger=join(logs,'steps.jsonl'),bytes=read(ledger),n=after.stepsBytes
  assert(Number.isSafeInteger(n)&&n>0&&n<=bytes.length&&bytes[n-1]===10)
  files[ledger]=sha(bytes.subarray(0,n))
  eq(files,after.files)
  eq(guard(window,tail,head),after.coverage)
  return receipts
}
