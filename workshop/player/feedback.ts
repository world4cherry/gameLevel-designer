import type {Sim} from '../engine/world'
import type {CarryGuide} from './landing'
import type {placementGoals} from './placement'

type Input={
  gesture:string
  missed:boolean
  guide:Pick<CarryGuide,'state'|'unstable'>|null
  rail:boolean
  railNotice?:'blocked'|'end'
  collection:boolean
}
const labels={place:'已归位',clear:'已移开',enter:'已入区',state:'已调好',eliminate:'已点中',mixed:'已就位',stage:''}

function instruction({guide,gesture}:Input){
  if(gesture==='pending')return '继续按住拿起'
  if(gesture==='push')return '推动中　·　松手停止施力'
  if(guide?.state==='suspended')return '请移回操作区再松手'
  if(guide?.state==='snap')return '已对准　·　松手归位'
  if(guide?.state==='blocked')return '移动受阻　·　请绕开或调高'
  if(guide?.unstable)return '重心偏离支撑　·　可能倾倒'
  if(guide)return '对准落点　·　滚轮或第二指调高'
  if(gesture==='carry')return '已拿起　·　滚轮或第二指调高'
  return ''
}

export function playerFeedback(goals:ReturnType<typeof placementGoals>,sim:Sim,input:Input){
  const {objects,detail}=sim.readFeedback()
  const {count,held,holding,pending,invalid}=goals.read(detail,objects)
  const {kind,total,clearance}=goals
  const {rail,collection}=input
  const tally=labels[kind]+(rail?' ':'　')+count+' / '+total
  const eliminated=kind==='eliminate'
  if(sim.hold.events)return {hint:eliminated?tally:'目标达成！',progress:1}
  if(invalid)return {hint:pending,progress:null}

  const action=instruction(input)
  const progress=total?count/total:null
  if(rail&&input.railNotice&&!holding){
    const message=input.railNotice==='end'?'已到轨道尽头':'前方受阻，试试其他滑块'
    return {hint:total?count+' / '+total+'　'+message:message,progress}
  }
  if(!total)return {hint:action||pending,progress}
  if(clearance&&!collection&&!rail){
    const hint=held?'松开手指':count<total?'区内剩余　'+(total-count)+' / '+total:
      holding?'保持在区域外…':pending
    return {hint,progress:sim.hold.elapsed/Math.max(1,sim.hold.ticks)}
  }
  const steps=rail?'　·　'+sim.moves+' 步':''
  if(action){
    const release=held&&count===total&&input.gesture==='carry'&&!input.guide
    return {hint:count+' / '+total+'　'+(release?'已拿起　·　请松手':action),progress}
  }
  let suffix=pending
  if(kind==='clear'){
    if(held&&count<total)suffix=rail?'':'移到警戒线外再松手'
    if(holding)suffix='保持清空…'
  }
  if(eliminated&&count<total){
    if(input.missed)suffix='错过了，试试轻点'
    else if(total>1&&count===total-1){
      const left=sim.items.filter(o=>o.alive&&o.click?.action==='eliminate')
      const wander=left[0]?.wander
      if(left.length===1&&wander&&(wander.lastSpeed??0)>wander.speed)suffix='最后一个加速了！'
    }
  }
  return {hint:tally+steps+(suffix?(rail?'　':'　·　')+suffix:''),progress}
}
