import type {Level} from '../engine/types'
import type {framingCoverage} from './framing-coverage'
import type {Issue} from './layout-inspect'
import type {measure} from './author-quality'

type Domain='data'|'framing'|'layout'|'visual'|'graphics'|'input'|'export'
export type Status='blocked'|'review'|'current'|'missing'|'stale'|'unknown'|'not-applicable'
export type Section={status:Status,evidence:string,[key:string]:unknown}
export type Finding={
  section:Domain,code:string,source:string,status:Status,next:string,
  path?:string,id?:string,stage?:string,viewport?:string,[key:string]:unknown
}
type Coverage=ReturnType<typeof framingCoverage>
type Area=NonNullable<Level['scene']['framing']>

// Compare the bounds already measured by framingCoverage. Keep both sides of a
// wide object, independent rail endpoints and reference points distinguishable.
export function outsideFindings(area:Area,rows:Coverage['outside'],source:'level'|'layout-plan',prefix:string){
  type Reading={source:string,measured:number,delta:number,path:string,bounds:typeof rows[number]['bounds']}
  const groups=new Map<string,Finding&{delta:number,count:number,sources:Reading[]}>()
  for(const [i,{id,stage,position,axes,bounds,source:geometry}] of rows.entries()){
    for(const [j,axis] of ['x','y','z'].entries()){
      if(!axes.includes(axis))continue
      for(const side of ['min','max'] as const){
        const limit=area[side][j],measured=bounds[side][j]
        const delta=side==='min'?limit-measured:measured-limit
        if(!(delta>1e-6))continue
        const path=prefix+'/'+i
        const category=geometry==='trigger'?'reference':'outline'
        const key=JSON.stringify([id,stage,position,axis,side,category])
        let group=groups.get(key)
        if(!group){
          group={section:source==='level'?'framing':'layout',source,status:'review',code:'framing-outside',
            id,stage,position,axis,side,category,limit,delta,unit:'m',path,count:0,sources:[],
            next:category==='reference'?'此处仅测规则或瞄准参考点，另查目标外廓与实际操作路径':
              '核对外廓和活动区，再看四屏原图、叠图和边缘操作。超界本身不能证明裁切或操作失败'}
          groups.set(key,group)
        }
        group.count++
        group.delta=Math.max(group.delta,delta)
        group.sources.push({source:geometry,measured,delta,path,bounds})
      }
    }
  }
  return [...groups.values()]
}

const advice:Record<string,string>={
  'center-not-pickable':'核对首个遮挡物和仍可触及的边缘，中心不可拾取不能证明整个物体不可操作',
  'possible-occlusion':'对照前景、真实射线和所有合法操作面，核实是否有意遮挡',
  'out-of-view':'对照原图和叠图检查视锥、完整外廓与任务所需入口',
  clipped:'核对视口边缘和近远裁剪面，实测走完整条操作路径',
  'small-target':'屏幕短边小于 44 CSS px，复查可命中的轮廓与触摸操作',
  'small-control':'控件短边小于 44 CSS px，复查实际触摸区域',
  'ui-overlap':'检查界面遮挡和首个接收输入的对象',
  overlap:'核对碰撞分件、穿插深度和实际接触',
  floating:'核对支承区、重力及稳定帧',
  'weak-support':'核对必要支承区和实际向上接触'
}
export function layoutFindings(issues:Issue[],path:string,source:'level'|'layout-plan'|'cover',viewport?:string){
  const findings:Finding[]=[]
  for(const [i,item] of issues.entries()){
    // These checks are static even inside an inspection. The measured outline
    // is counted once in its source domain, never once per rendering.
    if(item.code==='framing-outside'||item.code==='framing-live-required')continue
    const {severity,phase,code,id,evidence}=item
    findings.push({section:source==='cover'?'graphics':'layout',source,viewport,id,code,stage:phase,
      status:'review',severity,evidence,path:path+'/'+i,
      next:advice[code]??'对照布局与画面核对该物体，保留原检查级别'})
  }
  return findings
}

export function visualFindings(quality:ReturnType<typeof measure>,path:string){
  return quality.issues.map((issue,i):Finding=>{
    const {rule,part,id,code,evidence,next,status}=issue
    const detail=evidence as {phase?:string,segment?:number,source?:string}|null
    const observed=detail?.phase?.startsWith('stable-')||code==='center-hidden'
    return {section:'visual',code,id,part,rule,stage:detail?.phase??detail?.source??quality.stage,
      segment:detail?.segment,source:observed?'cover':'geometry',viewport:observed?'390x844':undefined,
      status:status==='fail'&&quality.stage==='instance'?'blocked':'review',severity:status,
      path:path+'/'+i,next}
  })
}
