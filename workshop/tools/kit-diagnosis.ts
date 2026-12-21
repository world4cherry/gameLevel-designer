import {existsSync,readdirSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {taskHash,type HandoffTask} from './handoff.ts'
import {repairOrder,responseTemplate,routes,type RepairItem} from './kit-repair'

// These are hypotheses for the author. A failed observation cannot turn
// into a pass, or imply that the author is allowed to edit that layer.
export function classify(message:string,trial?:string):RepairItem['kind']{
  if(/E_BUDGET/.test(message))return 'budget'
  if(/E_(NODE|DISK|FONT|BROWSER|SERVER|MOUNT|NETWORK)|ENOENT|ENOSPC|EACCES|browserType\.launch/.test(message))return 'environment'
  if(/E_(OFFSET|TRACE|SCREENSHOT)|\/offset\b/.test(message))return 'replay'
  if(/E_(ENGINE|RUNTIME|CAPABILITY)/.test(message))return 'engine'
  if(/E_(HIT|INTERACTION|PHYSICS)/.test(message))return 'physics'
  if(/E_ASSERT/.test(message)&&trial==='author')return 'gameplay'
  if(/E_(INPUT|TIMEOUT|SOLUTION)|Solution\b/.test(message)||trial==='solution'&&/E_ASSERT/.test(message))return 'solution'
  return 'config'
}

// Associate nth down with nth pointerdown. Moves may coalesce and are
// deliberately excluded. Keep incomplete checkpoints explicitly incomplete.
export function alignPresses(trace:any){
  const events=trace.input?.filter((e:any)=>e.type==='pointerdown')??[]
  return (trace.dispatch??[]).filter((e:any)=>e.type==='down').map((sent:any,i:number)=>{
    const timing=trace.timing?.find((t:any)=>t.step===sent.step)
    const received=events[i]
    const draw=received&&trace.draws?.find((d:any)=>d.received>=received.seq)
    const physics=received&&trace.frames?.find((f:any)=>f.tick>received.tick)
    const shift=timing?.offset
    const offset=!shift||!received?.center?'未知':
      Math.fround(received.center[0]+shift)===received.x&&Math.fround(received.center[1])===received.y?'匹配':'偏移失败'
    return {sample:timing?.sample??null,sent,received:received??null,physicsTick:physics?.tick??null,
      drawSeq:draw?.seq??null,drawTick:draw?.tick??null,offset}
  })
}
export function diagnose(task:HandoffTask,work:string,current:string){
  const order=repairOrder(task),identity=taskHash(task)
  const read=(file:string)=>JSON.parse(readFileSync(resolve(work,file),'utf8'))
  const optional=(file:string)=>existsSync(resolve(work,file))?read(file):null
  const failures:object[]=[]
  for(const id of readdirSync(resolve(work,'selfcheck')).sort()){
    if(!/^\d{13}-[\w-]{6}$/.test(id)||id===current)continue
    const prefix='selfcheck/'+id+'/'
    const command=read(prefix+'command.json'),result=optional(prefix+'result.json')
    if(result?.exitCode===0)continue
    const replay=optional(prefix+'replay.json')
    const run=replay?.stdout?.split(/\r?\n/)[0]
    const summary=/^evidence\/replay-[\w-]+$/.test(run)?optional(run+'/summary.json'):null
    const symptom=result?.error||result?.stderr||'缺少退出记录，交集成者核对中断现场'
    const kind=classify(symptom)
    const cases:object[]=[]
    for(const [i,row] of (summary?.cases??[]).entries()){
      if(row.result==='通过')continue
      // Paths in an author's reports never grant read authority.
      const stem=run+'/case-'+(i+1)
      const report=optional(stem+'.json')
      const trace=optional(stem+'.first-error.json')??optional(stem+'.frames.json')
      const kind=classify(row.code+' '+row.firstFailure,row.kind)
      const source=row.kind==='author'?'acceptance.json':'solution.json'
      const reproduction=[command.op,...command.args]
      cases.push({case:row.mode+'/'+row.kind+'/'+row.caseId,seed:row.seed,kind,route:routes[kind],
        reproduction,source:['level.json',source],confidence:'按首个错误码初判，须核对原始轨迹及解法',
        symptom:row.firstFailure,code:row.code,evidence:stem+'.json',expected:report?.expected??null,
        actual:report?.actual??null,presses:trace?alignPresses(trace):[]})
    }
    failures.push({attempt:id,op:command.op,args:command.args,evidence:prefix+'result.json',
      symptom,kind:cases.length?null:kind,route:cases.length?null:routes[kind],cases})
  }
  return {schemaVersion:1,taskHash:identity,key:task.key,order,failures,
    guidance:order?.items.map(item=>({id:item.id,route:routes[item.kind]}))??[],
    template:order?responseTemplate(order,identity):null}
}
