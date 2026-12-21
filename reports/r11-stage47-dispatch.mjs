// Optional Windows regression setup for the child driving the CDP session.
// The browser and all unrelated processes keep their own priority settings.
import {constants,getPriority,setPriority} from 'node:os'
import {appendFileSync} from 'node:fs'
import {resolve} from 'node:path'
if(process.platform==='win32'&&process.argv[1]&&resolve(process.argv[1])===resolve('tools/replay.ts')&&
  process.env.TOUCH_CHECK==='touch-dispatch'){
  const before=getPriority()
  setPriority(constants.priority.PRIORITY_ABOVE_NORMAL)
  const during=getPriority()
  if(during!==constants.priority.PRIORITY_ABOVE_NORMAL)throw Error('Cannot reserve dispatch priority')
  appendFileSync('../../touch-dispatch/controllers.jsonl',JSON.stringify({at:new Date(),pid:process.pid,before,during})+'\n')
  process.once('exit',()=>setPriority(before))
}
