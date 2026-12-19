import {Euler,MathUtils,Quaternion,Vector3} from 'three'

// Six columns, five rows. Only row two is the through line. Each car
// occupies consecutive cells, and can travel only along its long axis.
const dx=1.08,dz=1.23
const x=i=>-2.12+i*dx,z=j=>(j-2)*dz
const round=n=>Math.round(n*10000)/10000
const box=(parts,at,size,color,radius=.02,yaw=0)=>parts.push({
  shape:'box',at:at.map(round),size:size.map(round),color,radius,rotation:[0,yaw,0]
})
function chevron(parts,x,z,vertical,dir){
  for(const side of [-1,1]){
    const u=side*.091,v=dir*.035
    box(parts,[x+(vertical?u:v),.198,z+(vertical?v:u)], [.29,.022,.085],'#FFFCE5',.011,
      (vertical?0:90)+dir*side*(vertical?36:-36))
  }
}

function cargo(parts,id){
  const scale=id==='log'?.68:.72
  const tilt=new Quaternion().setFromEuler(new Euler(id==='log'?Math.PI/2:0,0,0))
  for(const p of parts){
    const rot=new Euler(...(p.rotation??[0,0,0]).map(MathUtils.degToRad))
    const q=new Quaternion().setFromEuler(rot).premultiply(tilt)
    p.rotation=new Euler().setFromQuaternion(q).toArray().slice(0,3).map(MathUtils.radToDeg)
    p.at=new Vector3(...p.at).applyQuaternion(tilt).multiplyScalar(scale)
      .add(new Vector3(0,id==='log'?.465:.61,0)).toArray()
    p.size=p.size.map(v=>v*scale)
    if(p.radius)p.radius*=scale
    if(p.tube)p.tube*=scale
  }
}

export function yard(level,art){
  level.scene.task='沿箭头拖动滑车，腾出空位。让三辆黄车全部离开横向铁轨。'
  level.scene.orbit.minPitch=68
  level.zones[0].size[2]=1.2
  level.onWin[0].message='铁轨已清空，列车安全通过！'
  const [scenery,train,...loads]=art.models
  const original=scenery.parts
  const deck=scenery.parts=original.slice(0,24)
  for(const p of original.slice(260,373)){
    p.at[2]*=.55
    p.size[2]*=.55
    deck.push(p)
  }
  for(let i=0;i<6;i++)for(const j of [0,1,3,4]){
    box(deck,[x(i),.03,z(j)],[dx-.035,.064,dz-.035],(i+j)%2?'#C7DBA2':'#C1D695',.03)
    for(const side of [-1,1])box(deck,[x(i)+side*.3,.065,z(j)],[.07,.012,.071],'#87AB73',.006)
  }
  // Keep the signal and greenery outside the sliding grid.
  for(const p of original.slice(373,389)){
    p.at[0]-=6.76
    p.at[2]-=.31
    deck.push(p)
  }
  for(const [u,v,h] of [[-3.38,2.52,.85],[-3.05,1.95,.51],[-3.14,-2.36,.48]]){
    deck.push({shape:'cylinder',color:'#855B3B',at:[u,h*.3,v],size:[.18,h*.6,.18]})
    for(let n=0;n<3;n++)deck.push({shape:'cone',color:['#276547','#388F51','#72B952'][n],
      at:[u,h*(.65+.31*n),v],size:[h*(1.08-.18*n),h*.84,h*(1.08-.18*n)]})
  }
  const cars=[]
  function car(id,i,j,len,vertical){
    const width=(vertical?1:len)*dx-.085,depth=(vertical?len:1)*dz-.085
    const position=[x(i+(vertical?0:(len-1)/2)),.285,z(j+(vertical?(len-1)/2:0))].map(round)
    const rail=(vertical?[z((len-1)/2),z(4-(len-1)/2),dz]:[x((len-1)/2),x(5-(len-1)/2),dx]).map(round)
    cars.push({id,prefab:'box@1',tags:vertical?['obstacle']:['shunter'],position,size:[round(width),.37,round(depth)],
      physics:{type:'kinematic',translations:[!vertical,false,vertical],material:'metal'},
      behaviors:[{type:'drag',plane:'XZ',rail}]})
    const model=loads.find(m=>m.bind===id)??{bind:id,parts:[]}
    const parts=model.parts
    if(vertical)cargo(parts,id)
    else art.models.push(model)
    box(parts,[0,-.065,0],[width,.24,depth],'#364A50',.09)
    box(parts,[0,.074,0],[width,.22,depth],vertical?'#FFB42C':'#178184',.085)
    if(!vertical){
      box(parts,[0,.187,0],[width-1.02,.025,.71],'#10656E',.012)
      for(let h=1;h<len;h++)box(parts,[(h-len/2)*dx,.205,0],[.065,.042,.57],'#499A99')
    }
    for(const sign of [-1,1]){
      const cx=vertical?0:sign*(width/2-.255),cz=vertical?sign*(depth/2-.255):0
      if(vertical)box(parts,[cx,.187,cz],[.63,.016,.385],'#B6621E',.008)
      chevron(parts,cx,cz,vertical,sign)
      if(!vertical)for(const side of [-1,1])box(parts,[cx,.19,.38*side],[.19,.024,.04],'#88C7AE',.01)
    }
  }
  car('rock',5,1,2,true)
  car('crate',2,1,2,true)
  car('log',1,2,2,true)
  car('shunt-a',0,1,2,false)
  car('shunt-b',2,3,3,false)
  car('shunt-c',2,0,3,false)
  car('shunt-d',1,4,3,false)
  car('shunt-e',4,4,2,false)
  level.objects=[...cars,...level.objects.filter(o=>o.physics.type==='fixed')]
}
