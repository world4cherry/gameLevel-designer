declare const __AUTHOR_KIT__:boolean
import {solveLayout} from './layout-solver'
import {inspect,observation,stability,thresholds,type Issue} from './layout-inspect'
import type {LayoutSource} from './layout-geometry'
import {captureLayout} from './framing-audit'

/** Read a verified draft and return a separate Level proposal. No file or player writes. */
export function assistLayout(doc:LayoutSource,plan:unknown={constraints:[]},sample?:unknown,audience:'internal'|'author'='internal'){
  const solution=solveLayout(doc.level,plan),source={...doc,level:solution.level}
  const obs=observation(sample)
  const issues:Issue[]=[]
  for(const ui of obs?.ui??[])if(ui.control&&Math.min(ui.width,ui.height)<thresholds.touchCSS)
    issues.push({phase:'ui',severity:'review',code:'small-control',id:ui.label,evidence:ui})
  const initial=inspect(source,solution.contacts,issues,obs)
  const reason=stability(solution.level,obs)
  const stable=reason?{status:'unknown' as const,reason}:(()=>{
    const last=obs!.frames.at(-1)!
    const snapshot=inspect(source,solution.contacts,issues,obs,last)
    return {status:'observed' as const,from:last.tick-thresholds.ticks,...snapshot,
      displacement:snapshot.bodies.map((b,i)=>({id:b.id,delta:b.position.map((v,j)=>v-initial.bodies[i].position[j])}))}
  })()
  return {...solution,thresholds,initial,stable,issues,
    units:'XYZ +Y up, m, Euler XYZ degrees, column-major matrices, CSS px',
    camera:{kind:solution.level.scene.camera??'orthographic',orbit:obs?.orbit??null,
      ...(solution.level.scene.framing?{framing:solution.level.scene.framing,...captureLayout(source)}:{}),
      projection:obs?.projection??null,viewport:obs?.viewport??null},
    ui:obs?.ui??null,materials:obs?.visuals??null,
    lighting:solution.level.scene.art?
      {source:'gallery',hemisphere:1.75,directional:2.15,position:[-4,9,3],shadows:true}:
      {source:'view',hemisphere:1.85,directional:2.1,position:[-4,9,4],shadows:false},
    limits:['碰撞分件与模型按世界轴包围盒筛查，不能证明受力、命中、遮挡或任务归属',
      '初态复用采样相机，屏幕尺寸取视口内投影包围盒。未采样时屏幕风险未知',
      (typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__||audience==='author'?'画面识别度、真机操作舒适度仍需人工复核':'样板、识别、真机舒适度、C03 与 A09 待人工复核')]}
}

