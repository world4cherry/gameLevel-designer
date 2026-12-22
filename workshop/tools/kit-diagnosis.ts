import {collectFailures} from './author-diagnosis'
export {classify,alignPresses} from './author-diagnosis'
import {taskHash,type HandoffTask} from './handoff.ts'
import {repairOrder,responseTemplate,routes} from './kit-repair'

export function diagnose(task:HandoffTask,work:string,current:string){
  const order=repairOrder(task),identity=taskHash(task)
  const failures=collectFailures(work,current,routes,'缺少退出记录，交集成者核对中断现场')
  return {schemaVersion:1,taskHash:identity,key:task.key,order,failures,
    guidance:order?.items.map(item=>({id:item.id,route:routes[item.kind]}))??[],
    template:order?responseTemplate(order,identity):null}
}
