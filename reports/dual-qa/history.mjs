// Record a historical exclusion set before live scoring. No historical files are modified.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const sha=x=>createHash('sha256').update(x).digest('hex')
const get=p=>JSON.parse(readFileSync(p))
const [out,...roots]=process.argv.slice(2)
if(roots.length===1){
  const history=get(out),fresh=get(roots[0]).shots
  const keys=new Set(history.flatMap(h=>h.rows.flat()))
  assert(fresh.length>0)
  for(const {trace,fingerprint} of fresh){
    assert(trace&&fingerprint&&!keys.has(trace)&&!keys.has(fingerprint))
    keys.add(trace)
    keys.add(fingerprint)
  }
  console.log(sha(readFileSync(out)),fresh.length,history.map(h=>[h.rows.length,h.incomplete]))
}else{
  assert(roots.length>1)
  const result=[]
  for(const base of roots){
    const rows=[]
    let incomplete=0
    for(const d of readdirSync(base).filter(n=>/^replay-[\w-]+$/.test(n))){
      for(const n of readdirSync(join(base,d)).filter(n=>/^case-\d+\.frames\.json$/.test(n))){
        const raw=readFileSync(join(base,d,n)),t=JSON.parse(raw),id=[sha(raw)]
        if(t.frames&&t.draws&&t.input)id.push(sha(JSON.stringify([t.frames,t.draws,t.input])))
        else incomplete++
        rows.push(id)
      }
    }
    assert(rows.length>0)
    console.log(rows.length,incomplete)
    result.push({rows,incomplete})
  }
  writeFileSync(out,JSON.stringify(result),{flag:'wx'})
}
