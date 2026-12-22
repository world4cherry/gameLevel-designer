import {createHash} from 'node:crypto'
import {Matrix4,Quaternion,Ray} from 'three'
import type {Model} from '../player/miniatures'
import type {Axis,Level,XYZ} from '../engine/types'
import {orientation,zero,type LayoutSource} from './layout-geometry'
import {observation,stability} from './layout-inspect'
import {contact,dimensions,directions,envelope,geometry,magnitudes,pose,proxyCoverage,supportedAlong,sweep,unit,vec,
  type Item,type Pose} from './visual-quality-geometry'
import {visualPlan,type Instance,type Sample,type Waypoint} from './visual-quality-plan'
export {fitMaterials,type VisualPlan} from './visual-quality-plan'

type Rule='G01'|'G02'|'G03'|'G04'|'G05'|'G06'|'G07'|'G08'|'G09'
type Status='measured'|'review'|'fail'
type Options={
  player?:string,approved?:readonly string[],previous?:Record<string,string>,observation?:unknown,
  hits?:readonly {id:string,actual:string|null,tick:number}[]
}
type Check={
  rule:Rule,id:string,part:string,code:string,status:Status,sample:string|null,version:number|null,
  basis:string|null,frame:string,view:string,next:string,evidence:unknown
}
type Emit=(rule:Rule,code:string,status:Status,evidence:unknown,next:string,part?:string)=>void
const axis=(a:Axis)=>'xyz'.indexOf(a)
const result=(bad:boolean,approx=false):Status=>!bad?'measured':approx?'review':'fail'
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const epsilon=1e-6
const compare=(actual:number,expected:number,tolerance:number)=>({
  actual,expected,delta:actual-expected,tolerance,bad:Math.abs(actual-expected)>tolerance+epsilon
})
const localPose=(item:Item):Pose=>({position:item.spec?.position??zero,q:orientation(item.spec?.rotation)})
const at=({position,q}:Pose)=>pose(position,q)
const exception=(s:Sample|undefined,kind:string)=>s?.exceptions?.find(e=>e.kind===kind)

// This digest identifies the physical example used for art review across
// instances. Retain the unrounded, pose-sensitive fingerprint separately.
function specimenHash(item:Item){
  const precise=(n:number)=>Number(n.toPrecision(9))
  if(item.placement){
    const {sha,scale}=item.placement
    return hash(['glb',sha,scale.map(n=>precise(n/Math.max(...scale)))])
  }
  if('parts' in item.details){
    const parts=(item.details as Model).parts
    const scale=Math.max(...parts.flatMap(p=>p.size))
    const first=parts[0].at
    const length=(n:number)=>precise(n/scale)
    return hash(['procedural',parts.map(p=>{
      const [w,h,d]=p.size
      const tube=p.shape==='torus'||p.shape==='ring'?Math.min(.24,(p.tube??h/2)/Math.min(w,d)):0
      const rotation=directions(pose(zero,orientation(p.rotation))).flatMap(v=>v.toArray().map(n=>Number(n.toFixed(9))))
      return [p.shape,p.size.map(length),p.at.map((n,j)=>length(n-first[j])),rotation,
        length(p.radius??0),precise(tube),p.flutter??0,p.color.toLowerCase()]
    })])
  }
  const size=(item.details as {size:XYZ}).size
  return hash(['prefab',item.spec?.prefab,item.spec?.physics.collider?.shape,item.spec?.color,
    size.map(n=>precise(n/Math.max(...size)))])
}

function structure(item:Item,s:Sample|undefined,i:Instance|undefined,emit:Emit){
  const {parts,placement,nominal}=item,body=at(localPose(item))
  const basisRotation:XYZ=i?.basisRotation??[0,placement?.yaw??0,0]
  const toBody=pose(zero,orientation(basisRotation)),toBasis=toBody.clone().invert()
  const size=dimensions(envelope(parts)),world=dimensions(envelope(parts,body))
  const natural=dimensions(envelope(parts,toBasis))
  const metadata=parts.map(p=>{
    const scales=magnitudes(p.matrix)
    return {path:p.path,shape:p.shape,source:dimensions(p.source),localScale:scales,
      local:dimensions(envelope([p])),world:dimensions(envelope([p],body)),
      toBody:p.matrix.toArray(),worldAxes:directions(body.clone().multiply(p.matrix)).map(v=>v.toArray())}
  })
  const info={size,natural,basisRotation,world,parts:metadata,placement}
  // Opposite directions are equivalent for an axle, not for a handle, tip
  // or exit sign. Use the authored transform even with a custom measure basis.
  if(i?.facing){
    const {local,world,part,angle}=i.facing
    const source=part===undefined?undefined:parts[part]
    if(part!==undefined&&!source)emit('G04','facing-missing','review',i.facing,'核对指向部件序号')
    else{
      const model=source?.matrix??(placement?new Matrix4().fromArray((item.details as {toLocal:number[]}).toLocal):pose())
      const direction=vec(local).normalize().transformDirection(body.clone().multiply(model))
      const target=vec(world).normalize()
      const check=compare(direction.angleTo(target)*180/Math.PI,0,angle)
      emit('G04','facing',result(check.bad,nominal||!!source?.animated||!s),
        {local,direction:direction.toArray(),target:target.toArray(),...check},
        '复核初态的正反方向、导入轴、摆放旋转及刚体朝向',source?.path)
    }
  }
  if(nominal)emit('G01','nominal','review',size,'预制体只有名义边界，对照实际外轮廓')
  if(placement){
    const spread=Math.max(...placement.scale)/Math.min(...placement.scale)-1
    const allowed=exception(s,'stretch')
    emit('G02','placement',result(spread>epsilon&&!allowed,!s),{...placement,spread,tolerance:epsilon,allowed},
      '检查 placement.stretch 与父级倍率，换型或提交有依据的例外')
    for(const p of metadata){
      const scale=p.localScale
      if(Math.max(...scale)-Math.min(...scale)>epsilon*Math.max(...scale)&&!allowed&&spread<=epsilon)
        emit('G02','source-transform','review',p,'源文件节点含非等比变换，核对原作建模依据',p.path)
    }
  }else if(!nominal)emit('G02','procedural','measured',{parentScale:[1,1,1]},'按各部件源尺寸复核')
  if(!s){
    emit('G01','missing-reference','review',{natural,basisRotation},'补充长、高、宽参考轴和样板容差，避免按统一高度误判')
    return info
  }
  const {axes,size:ref,tolerance}=s
  const [length,height,width]=axes.map(a=>natural[axis(a)])
  if(!length||!height||!width){
    emit('G01','degenerate','review',size,'平面或退化模型需另核厚度')
    return info
  }
  const ratios=[height/length,height/width]
  const basis=[ref[1]/ref[0],ref[1]/ref[2]]
  for(const [j,actual] of ratios.entries()){
    const check=compare(actual,basis[j],basis[j]*tolerance)
    emit('G01',j?'height-width':'height-length',result(check.bad,nominal),{axes,basisRotation,...check},
      '核对自身基准轴和样板高度，调整结构或换模型')
  }
  if(i?.scale!==undefined){
    axes.forEach((a,j)=>{
      const expected=ref[j]*i.scale!,check=compare(natural[axis(a)],expected,expected*tolerance)
      emit('G01','dimension',result(check.bad,nominal),{axis:a,...check},'核对实例约定尺寸和等比倍率')
    })
  }
  if((s.fit==='procedural')!==(!placement&&!nominal))
    emit('G02','fit-mode','review',{fit:s.fit,placement},'核对适配策略和实际来源')
  if(parts.length>1&&!s.parts?.length)emit('G03','missing-parts','review',parts.length,'标注关键分件及轴向')
  for(const d of s.parts??[]){
    const p=parts[d.index]
    if(!p){emit('G03','part-missing','review',d,'指定实际部件索引');continue}
    const scales=metadata[d.index].localScale,raw=metadata[d.index].source
    const actual=raw.map((v,j)=>v*scales[j])
    const relative=d.relativeTo??axes[0]
    const multiplier=natural[axis(relative)]/ref[axes.indexOf(relative)]
    const checkSize=(code:string,value:number,target:number)=>{
      const expected=target*multiplier,check=compare(value,expected,expected*(d.tolerance??tolerance))
      emit('G03',code,result(check.bad,nominal),{label:d.label,relative,multiplier,...check},'按样板比例重做该分件',p.path)
    }
    d.size?.forEach((n,j)=>checkSize('local-'+'xyz'[j],actual[j],n))
    if(d.diameter!==undefined){
      checkSize('diameter-x',actual[0],d.diameter)
      checkSize('diameter-z',actual[2],d.diameter)
    }
    if(d.thickness!==undefined)checkSize('thickness-y',actual[1],d.thickness)
    if(d.along){
      const direction=vec(metadata[d.index].worldAxes[1]),target=unit[axis(d.along)].clone().transformDirection(toBody).transformDirection(body)
      const angle=Math.acos(Math.min(1,Math.abs(direction.dot(target))))*180/Math.PI
      const check=compare(angle,0,d.angle??1)
      emit('G04','local-y',result(check.bad,nominal),{label:d.label,direction:direction.toArray(),
        along:d.along,target:target.toArray(),...check},'检查局部 Y 轴旋转、导入轴和父级朝向',p.path)
    }else if(d.diameter||d.thickness)emit('G04','missing-axis','review',d,'补充轴向 along',p.path)
    if(!d.size&&!d.diameter&&!d.thickness)emit('G03','missing-size','review',d,'标出功能尺寸',p.path)
  }
  for(const row of s.spacing??[]){
    const a=parts[row.a],b=parts[row.b]
    if(!a||!b){emit('G03','spacing-missing','review',row,'指定有效部件中心');continue}
    const index=axis(row.axis)
    const ca=envelope([a],toBasis).getCenter(vec(zero)),cb=envelope([b],toBasis).getCenter(vec(zero))
    const multiplier=natural[index]/ref[axes.indexOf(row.axis)]
    const check=compare(Math.abs(ca.getComponent(index)-cb.getComponent(index)),row.distance*multiplier,row.tolerance)
    emit('G03','spacing',result(check.bad,nominal),{...check,axis:row.axis,multiplier,other:b.path},
      '按基准轴复核部件中心间距',a.path)
  }
  if(parts.length>1&&!s.joints?.length)emit('G06','missing-joints','review',parts.length,'标注连接锚点及活动间隙')
  function outside(index:number,anchor:XYZ){
    // Polygonal rings can miss the analytic extrema. Authoring anchors are
    // specified against the procedural dimensions, before tessellation.
    if('parts' in item.details){
      const size=(item.details as Model).parts[index].size
      return anchor.some((n,j)=>Math.abs(n)>size[j]/2+epsilon)
    }
    return parts[index].source.distanceToPoint(vec(anchor))>epsilon
  }
  for(const j of s.joints??[]){
    const a=parts[j.a],b=parts[j.b]
    if(!a||!b){emit('G06','joint-missing','review',j,'指定有效连接部件');continue}
    // Procedural dimensions already include instance scale. Imported
    // mesh transforms carry that scale themselves. Gaps stay in world metres.
    const factor='parts' in item.details?i?.scale??1:1
    const anchorA=vec(j.anchorA).multiplyScalar(factor).toArray()
    const anchorB=vec(j.anchorB).multiplyScalar(factor).toArray()
    if(outside(j.a,anchorA)||outside(j.b,anchorB))
      emit('G06','external-anchor','review',j,'锚点位于部件边界外，核对隐藏转轴或悬挂结构',a.path)
    const pa=vec(anchorA).applyMatrix4(a.matrix),pb=vec(anchorB).applyMatrix4(b.matrix)
    const check=compare(pa.distanceTo(pb),j.gap,j.tolerance)
    emit('G06','joint',result(check.bad,nominal),{...check,anchorScale:factor,other:b.path,a:pa.toArray(),b:pb.toArray()},
      '检查连接锚点、装配偏移和活动间隙',a.path)
  }
  return info
}

function collision(item:Item,s:Sample|undefined,emit:Emit){
  const {parts,proxies,nominal,spec}=item
  const simplified=exception(s,'simplified')
  if(!proxies.length){
    const scenery=exception(s,'scenery')
    emit('G07','unbound',scenery?'measured':'review',{scenery},'核对是否为仅遮挡视线的装饰')
    return
  }
  const visible=envelope(parts),physical=envelope(proxies)
  const delta=['min','max'].map((_,k)=>
    (k?physical.max:physical.min).clone().sub(k?visible.max:visible.min).toArray())
  const tolerance=s?.proxyTolerance
  const exceeded=tolerance===undefined||delta.flat().some(v=>Math.abs(v)>tolerance+epsilon)
  emit('G07','proxy',result(exceeded,nominal||tolerance===undefined||!!simplified),
    {visible,physical,delta,tolerance,simplified,pick:spec?.behaviors?.length?'mesh':'occluder'},
    '核对隔空阻挡或穿插，简化代理仍需注明容差并实测')
  if(!nominal){
    const coverage=proxyCoverage(item)
    const risk=tolerance===undefined||coverage.worst>tolerance+epsilon
    emit('G07','vertex-distance',risk?'review':'measured',{...coverage,tolerance,simplified},
      '核对最突出顶点与最近的碰撞分件，用叠图和实际碰撞判断局部穿插',coverage.example?.part)
  }
}

// Compare a visible point on the support to the first physical surface
// along its normal. A broad-phase box for a curved collider is insufficient.
function contactProxy(support:Item,world:Matrix4,point:XYZ,normal:XYZ,tolerance:number|undefined,emit:Emit,part:string){
  if(!support.proxies.length)return
  const inverse=world.clone().invert()
  const target=vec(point).applyMatrix4(inverse),direction=vec(normal).transformDirection(inverse)
  let first:{path:string,gap:number,solid:boolean}|undefined
  for(const proxy of support.proxies){
    const reach=proxy.source.distanceToPoint(target)+vec(dimensions(proxy.source)).length()+1
    const ray=new Ray(target.clone().addScaledVector(direction,reach),direction.clone().negate())
    const hit=ray.intersectBox(proxy.source,vec(zero))
    if(hit){
      const gap=hit.sub(target).dot(direction)
      if(!first||gap>first.gap)first={path:proxy.path,gap,solid:proxy.solid}
    }
  }
  const check=first?.solid&&tolerance!==undefined?compare(first.gap,0,tolerance):null
  const evidence={support:support.id,point,normal,first,check}
  emit('G07','support-proxy',check&&!check.bad?'measured':'review',evidence,
    '对照支承面与脚下实际碰撞面，检查孔洞、台阶或简化理由',part)
}

const snapOf=(item:Item)=>item.spec?.behaviors?.find(b=>b.type==='snap')
function snapPose(item:Item):Pose{
  const snap=snapOf(item)!
  return {position:snap.position,q:orientation(snap.rotation??item.spec?.rotation)}
}
type Route={source:string,points:Waypoint[],required:boolean,estimate?:boolean,start?:Pose}
function paths(level:Level,item:Item,i?:Instance):Route[]{
  const paths:Route[]=[]
  if(i?.path)paths.push({source:'path',points:i.path,required:true})
  const drag=item.spec?.behaviors?.find(b=>b.type==='drag')
  if(drag?.rail){
    const axis=item.spec?.physics.translations?.[0]?0:2
    const points=drag.rail.slice(0,2).map(v=>{
      const position:XYZ=[...item.spec!.position]
      position[axis]=v
      return {position}
    })
    paths.push({source:'rail',points,required:false})
  }
  for(const {motion} of level.onWin)if(motion?.target===item.id){
    paths.push({source:'exit',points:[{position:motion.to}],required:false})
  }
  // Only vertical carry has a camera-independent lift ray. Probe a centred
  // release as one possible gesture, never as the user's required path.
  const snap=snapOf(item)
  if(drag?.liftMode==='vertical'){
    const [x,y,z]=item.spec!.position
    const h=item.spec!.physics.translations?.[1]===false?y:Math.max(y,drag.carryHeight??y)
    const points:Waypoint[]=[{position:[x,h,z]}]
    if(snap){
      const above:XYZ=[snap.position[0],h,snap.position[2]]
      points.push({position:above})
      if(snap.rotation)points.push({position:above,rotation:snap.rotation})
      points.push({position:snap.position})
    }
    paths.push({source:snap?'carry-snap':'lift',points,required:false,estimate:true})
  }else if(snap){
    paths.push({source:'snap-end',start:snapPose(item),points:[{position:snap.position}],required:false,estimate:true})
  }
  return paths
}

type ContactSegments=Map<string,{minGap:number,tolerance:number}>
const segmentKey=(part:string,surface:string,segment:number)=>JSON.stringify([part,surface,segment])
function clearance(item:Item,items:Map<string,Item>,routes:ReturnType<typeof paths>,obstacles:string[],
  neighbors:string[],contacts:ContactSegments,emit:Emit){
  const moving=item.spec?.behaviors?.some(b=>b.type==='drag'||b.type==='wander')
  if(moving&&!routes.some(route=>route.source==='path'||route.source==='rail'))
    emit('G08','missing-path','review',null,'标注必要运动路径和转角')
  let budget=150000
  for(const {source,points,required,estimate,start} of routes){
    let from=start??localPose(item)
    if(source==='carry-snap'){
      const snap=snapOf(item)!,height=points[0].position[1]
      const rise=height-snap.position[1],limit=snap.heightTolerance??snap.radius
      const bad=Math.abs(rise)>limit+epsilon||snap.viaTop&&rise<=0
      emit('G08','snap-height',bad?'review':'measured',
        {height,target:snap.position[1],rise,limit,viaTop:!!snap.viaTop,aimHeight:snap.aimHeight},
        '核对默认提起高度、吸附高度范围和入口，实测调高或降低后的松手点')
    }
    const poses=obstacles.map(id=>({id,snapped:false}))
    if(estimate)poses.push(...neighbors.map(id=>({id,snapped:true})))
    if(source==='exit'){
      // The player starts the animation at settlement, not at spawn.
      // A declared endpoint is only a hypothesis until checked in a real run.
      const route=routes.find(r=>r.source==='path')
      emit('G08','exit-pose','review',{source,start:route?.points.at(-1)??null,to:points[0].position},
        '按实跑结算位姿复核驶离路径，不能以初始位置代替')
      if(!route?.points.length)continue
      for(const p of route.points)from={position:p.position,q:p.rotation?orientation(p.rotation):from.q}
    }
    for(const [segment,w] of points.entries()){
      const to={position:w.position,q:w.rotation?orientation(w.rotation):from.q}
      const evidence={source,segment,from:from.position,to:to.position,rotation:[from.q.toArray(),to.q.toArray()]}
      const cost=1+Math.ceil(from.q.angleTo(to.q)*90/Math.PI)
      let hits=0
      for(const {id,snapped} of poses){
        const other=items.get(id)
        if(!other||id===item.id){hits++;emit('G08','obstacle-missing','review',id,'核对障碍物 ID');continue}
        const obstaclePose=snapped?snapPose(other):localPose(other)
        const fixed=at(obstaclePose)
        const allowed=[]
        let clear=!!item.proxies.length&&!!other.proxies.length
        for(const mode of ['parts','proxies'] as const){
          const target=other[mode].length?other[mode]:mode==='parts'?other.proxies:[]
          let first:{part:string,obstacle:string,exact:boolean,first:number,last:number}|undefined
          for(const a of item[mode])for(const b of target){
            if((budget-=cost)<0){
              emit('G08','budget','review',evidence,'扫掠量超限，拆分路径并补充实跑核对')
              return
            }
            const hit=sweep(a,from,to,b,fixed)
            const tolerance=source==='path'&&mode==='parts'&&contacts.get(segmentKey(a.path,b.path,segment))
            if(hit&&tolerance){
              allowed.push({part:a.path,obstacle:b.path,...tolerance,...hit})
              continue
            }
            if(hit&&(!first||hit.exact&&!first.exact||hit.exact===first.exact&&hit.first<first.first))
              first={...hit,part:a.path,obstacle:b.path}
          }
          if(!first)continue
          if(mode==='proxies')clear=false
          hits++
          const decisive=first.exact&&required&&other.spec?.physics.type==='fixed'&&other[mode].length>0
          emit('G08','sweep',decisive?'fail':'review',{...evidence,id,mode,...first,
            ...(estimate?{snapped,obstaclePosition:obstaclePose.position,obstacleRotation:obstaclePose.q.toArray()}:{})},
            estimate?'检查提起、横移、转正和落位净空，交换摆放顺序实跑，核对容器内底和开口':
              '核对扫掠区间和实跑帧，检查梁底或转角，必要时请求空间变更',first.part)
        }
        for(const overlap of allowed){
          hits++
          emit('G08','support-tolerance',clear?'measured':'review',{...evidence,id,...overlap,clear},
            '仅声明支承面内的微小视觉交叠可按接地偏差核对，另查碰撞净空',overlap.part)
        }
      }
      if(!hits)emit('G08','sweep',source==='exit'?'review':'measured',
        {...evidence,obstacles,...(estimate?{neighbors}:{})},'复核真实运动和动态遮挡')
      from=to
    }
  }
}

export function visualQuality(doc:LayoutSource,input?:unknown,options:Options={}){
  const {level}=doc,plan=visualPlan(level,input),items=geometry(doc)
  const obs=observation(options.observation),unstable=stability(level,obs)
  const frame=unstable?undefined:obs!.frames.at(-1)!
  const stableItems=frame&&[...items.values()].some(o=>o.parts.some(p=>p.animated))?geometry(doc,frame.tick):items
  const samples=new Map(plan.samples.map(s=>[s.id,s]))
  const instances=new Map(plan.instances.map(i=>[i.id,i]))
  const sampleHashes:Record<string,string>=Object.fromEntries(plan.samples.map(s=>[s.id,hash(s)]))
  const palette=level.scene.art?JSON.parse(doc.data.get('art.json')!.toString('utf8').replace(/^\uFEFF/,'')).palette:null
  const geometryHashes=new Map([...items.values()].map(o=>[o.id,hash([o.details,o.spec])]))
  const checks:Check[]=[]
  const objects=[]
  const stablePose=(o:Item)=>{
    const f=frame?.objects.find(f=>f.id===o.id)
    return f?pose(f.position,new Quaternion().fromArray(f.orientation).normalize()):at(localPose(o))
  }
  function reporter(id:string,path:string,s?:Sample):Emit{
    return (rule,code,status,evidence,next,part=path)=>{
      const frame=code==='support-proxy'?'world':rule==='G01'||rule==='G03'?'reference':rule==='G04'||rule==='G05'||rule==='G08'?'world':rule==='G09'?'revision':'body'
      const view=rule==='G05'?'low':rule==='G07'?'overlay':rule==='G08'?'top':'side'
      checks.push({rule,id,part,code,status,sample:s?.id??null,version:s?.version??null,
        basis:s?.reference??null,frame,view,evidence,next})
    }
  }
  for(const item of items.values()){
    if(!item.parts.length)continue
    const {id,path,spec}=item,i=instances.get(id),s=i?samples.get(i.sample):undefined
    const sampleHash=s?sampleHashes[s.id]:null,approved=!!sampleHash&&!!options.approved?.includes(sampleHash)
    const emit=reporter(id,path,s)
    if(!s)emit('G09','missing-sample','review',i??null,'补充样板并映射可见物体')
    else{
      emit('G09',approved?'approved':'unapproved',approved?'measured':'review',{sampleHash},'提交代表样板并等待负责人确认')
      const versions=plan.samples.filter(t=>t.category===s.category&&t.id!==s.id&&plan.instances.some(j=>j.sample===t.id))
      if(versions.length)emit('G09','mixed-samples','review',versions.map(t=>t.id),'同类物品核对统一样板，结构不同请细分类别')
    }
    const routes=paths(level,item,i)
    const obstacles=routes.length?[...new Set([
      ...[...items.values()].filter(o=>o.id!==id&&o.spec?.physics.type==='fixed').map(o=>o.id),
      ...i?.obstacles??[]
    ])]:[]
    const neighbors=routes.some(r=>r.estimate)?[...items.values()].filter(o=>o.id!==id&&snapOf(o)).map(o=>o.id):[]
    const dependencies=[...new Set([...i?.contacts?.map(c=>c.support)??[],...obstacles,...neighbors])].sort()
    const fingerprint=hash([level.id,level.scene,palette,level.seed,options.player,geometryHashes.get(id),sampleHash,i,routes,
      dependencies.map(k=>[k,geometryHashes.get(k)])])
    const previous=options.previous&&Object.hasOwn(options.previous,id)?options.previous[id]:undefined
    if(previous&&previous!==fingerprint)emit('G09','changed','review',{previous,fingerprint},'依赖变化，请重采该实例')
    const info=structure(item,s,i,emit)
    collision(item,s,emit)
    const contacts:ContactSegments=new Map()
    const suspended=exception(s,'suspended')??exception(s,'scenery')
    if(!i?.contacts?.length)emit('G05','no-support',suspended?'measured':'review',{suspended},
      '标注接地点和支承面，悬挂件需说明依据')
    for(const c of i?.contacts??[]){
      const support=items.get(c.support)
      if(!support||id===c.support||!item.parts[c.part]||!support.parts[c.surface]){
        emit('G05','missing-surface','review',c,'核对支承物及分件索引')
        continue
      }
      const dynamic=[spec,support.spec].some(o=>o?.physics.type==='dynamic')
      function test(phase:string,world:Matrix4,surfaceWorld:Matrix4,stable=false,predicted=false){
        const source=stable?stableItems:items
        const foot=source.get(id)!.parts[c.part],surface=source.get(c.support)!.parts[c.surface]
        const reading=contact(foot,world,surface,surfaceWorld)
        const check=compare(reading.gap,c.gap,c.tolerance)
        const approx=!reading.exact||!reading.inside||item.nominal||predicted
        const transient=phase==='initial'&&dynamic
        const status=approx?'review':transient&&frame?'measured':result(check.bad,transient||!s)
        emit('G05','contact',status,{...reading,...check,phase,transient,support:c.support,part:surface.path},
          '按支承面法线复测，检查实际脚底、偏移与稳定帧',foot.path)
        if(reading.inside&&reading.exact&&!transient)
          contactProxy(source.get(c.support)!,surfaceWorld,reading.surface,reading.normal,s?.proxyTolerance,emit,foot.path)
        return reading
      }
      let from=localPose(item),lifted=false
      const base=at(localPose(support))
      let start=test('initial',at(from),base)
      if(frame)test('stable-'+frame.tick,stablePose(item),stablePose(support),true)
      else if(dynamic)emit('G05','unstable','review',unstable,'采集匹配的稳定帧')
      for(const [j,p] of (i?.path??[]).entries()){
        const to={position:p.position,q:p.rotation?orientation(p.rotation):from.q}
        if(!p.lifted){
          const fixed=support.spec?.physics.type==='fixed'
          const end=test('path-'+j,at(to),base,false,!fixed)
          if(!lifted){
            const foot=item.parts[c.part],surface=support.parts[c.surface]
            const continuous=fixed&&supportedAlong(foot,surface,base,from,to,start,end)
            if(continuous){
              const minGap=Math.min(start.gap,end.gap)
              if(minGap>=-c.tolerance-epsilon&&[start,end].every(r=>!compare(r.gap,c.gap,c.tolerance).bad))
                contacts.set(segmentKey(foot.path,surface.path,j),{minGap,tolerance:c.tolerance})
            }else{
              const middle=pose(vec(from.position).lerp(vec(to.position),.5).toArray(),from.q.clone().slerp(to.q,.5))
              const probe=contact(foot,middle,surface,base)
              emit('G05','support-path','review',{...probe,segment:j,at:.5,support:c.support,part:surface.path,
                ...compare(probe.gap,c.gap,c.tolerance)},'连续支承未证实，复看中间帧、支承宽度与离地状态',foot.path)
            }
          }
          start=end
        }
        lifted=!!p.lifted
        from=to
      }
    }
    if(spec?.behaviors?.some(b=>b.type==='drag'||b.type==='click')&&obs?.visible?.[id]===false)
      emit('G07','center-hidden','review',{tick:obs.tick},'中心不可拾取，检查前景与可操作区域')
    for(const hit of options.hits??[])if(hit.id===id)
      emit('G07','pick',result(hit.actual!==id),hit,'核对预期对象和实际首个拾取面')
    clearance(item,items,routes,obstacles,neighbors,contacts,emit)
    objects.push({id,path,sample:s?.id??null,sampleHash,approved,fingerprint,specimenHash:specimenHash(item),geometryHash:geometryHashes.get(id)!,
      dependencies,physics:spec?.physics.type??null,...info})
  }
  for(const i of plan.instances)if(!items.get(i.id)?.parts.length)
    reporter(i.id,'/instances')('G09','missing-visual','review',i,'检查实例绑定和可见模型')
  if(!objects.length)reporter(level.id,'/')('G09','empty','review',null,'检查可见模型')
  const issues=checks.filter(c=>c.status!=='measured')
  const status:Status=issues.some(c=>c.status==='fail')?'fail':issues.length?'review':'measured'
  const fingerprints:Record<string,string>=Object.fromEntries(objects.map(o=>[o.id,o.fingerprint]))
  return {schemaVersion:1,id:level.id,revision:level.revision,stage:plan.stage,status,
    player:options.player??null,stableTick:frame?.tick??null,issues,checks,objects,fingerprints,sampleHashes,
    limits:['静态几何和声明的路径不代替实跑、画面或审签','包围盒疑点、未采集的拾取和非箱形结构需要实测核对']}
}
