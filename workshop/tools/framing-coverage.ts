import type {Condition,Level,XYZ} from '../engine/types'
import {bodyGeometry,bounds,orientation,type Bounds,type LayoutSource} from './layout-geometry'
import {geometry,envelope,pose} from './visual-quality-geometry'

// Review only player targets. A table, wall or decorative prop may extend
// beyond the activity area. Conservative bounds do not prove visibility.
export function framingCoverage(level:Level,source?:LayoutSource){
  const area=level.scene.framing!
  const models=source?geometry(source):undefined
  const outside:{id:string,stage:string,position:XYZ,bounds:Bounds,axes:string[],source:string}[]=[]
  const pending:{id:string,reason:string}[]=[]
  let checked=0
  function compare(id:string,stage:string,position:XYZ,bounds:Bounds,source:string){
    checked++
    const axes=['x','y','z'].filter((_,i)=>bounds.min[i]<area.min[i]-1e-6||bounds.max[i]>area.max[i]+1e-6)
    if(axes.length)outside.push({id,stage,position,bounds,axes,source})
  }
  const point=(id:string,stage:string,p:XYZ)=>compare(id,stage,p,{min:p,max:p},'trigger')
  for(const spec of level.objects){
    const {id,behaviors=[],position,physics}=spec
    const drag=behaviors.find(b=>b.type==='drag'),wander=behaviors.find(b=>b.type==='wander')
    if(!drag&&!behaviors.some(b=>b.type==='click'))continue
    const model=models?.get(id)
    function check(stage:string,p:XYZ,rotation=spec.rotation){
      const body=bodyGeometry({...spec,position:p,rotation})
      compare(id,stage,p,body.world,'colliders')
      // Transform the mesh points once. Re-boxing after the placement yaw
      // and again after the body rotation overstates the area of a tilted cup.
      if(model?.parts.length)
        compare(id,stage,p,bounds(envelope(model.parts,pose(p,orientation(rotation)))),model.path)
    }
    check('initial',position)
    if(level.scene.art&&!model?.parts.length)pending.push({id,reason:'缺少已绑定的模型几何，需核对实际画面'})
    if(drag||wander||physics.type==='dynamic')
      pending.push({id,reason:'运动、转动和遮挡需实测，静态包围盒只覆盖已知姿态'})
    if(drag&&physics.translations?.[1]!==false){
      // pushLift specifies an absolute centre height. Ordinary lift is a
      // displacement. Neither includes a player's optional extra elevation.
      const y=drag.gesture==='pushLift'?Math.max(position[1],drag.carryHeight??position[1])
        :position[1]+(drag.lift??0)
      if(y>position[1])check('carry',[position[0],y,position[2]])
    }
    if(drag?.rail){
      const axis=physics.translations?.[0]?0:2
      for(const end of drag.rail.slice(0,2)){
        const p:XYZ=[...position]
        p[axis]=end
        check('rail',p)
      }
    }
    if(wander){
      check('wander',wander.min)
      check('wander',wander.max)
    }
    for(const snap of behaviors)if(snap.type==='snap'){
      check('snap',snap.position,snap.rotation)
      if(snap.aimHeight!==undefined)point(id,'aim',[snap.position[0],snap.aimHeight,snap.position[2]])
    }
    function trigger(rule:Condition){
      if(rule.type==='all'||rule.type==='any')rule.children.forEach(trigger)
      if(rule.type==='hold')trigger(rule.child)
      if(rule.type==='at'&&rule.target===id)point(id,'at',rule.position)
      if(rule.type==='countInZone'&&spec.tags?.includes(rule.tag)){
        const zone=level.zones.find(z=>z.id===rule.zone)
        if(zone)point(id,'zone',zone.center)
      }
    }
    trigger(level.winCondition)
  }
  return {checked,outside,pending,note:'仅提示超出声明活动区的风险，请核对实际画面和默认提起全程，必要时调整 scene.framing 范围'}
}
