// Six columns, five rows. Only row two is the through line. Each car
// occupies consecutive cells, and can travel only along its long axis.
const dx=1.08,dz=1.23
const x=i=>-2.12+i*dx,z=j=>(j-2)*dz
const round=n=>Math.round(n*10000)/10000
export function yard(level,art){
  level.scene.task=art.task
  level.scene.orbit.minPitch=68
  level.zones[0].size[2]=1.2
  level.onWin[0].message='铁轨已清空，列车安全通过！'
  const cars=[]
  function car(id,i,j,len,vertical){
    const width=(vertical?1:len)*dx-.085,depth=(vertical?len:1)*dz-.085
    const position=[x(i+(vertical?0:(len-1)/2)),.285,z(j+(vertical?(len-1)/2:0))].map(round)
    const rail=(vertical?[z((len-1)/2),z(4-(len-1)/2),dz]:[x((len-1)/2),x(5-(len-1)/2),dx]).map(round)
    cars.push({id,prefab:'box@1',tags:vertical?['obstacle']:['shunter'],position,size:[round(width),.37,round(depth)],
      physics:{type:'kinematic',translations:[!vertical,false,vertical],material:'metal'},
      behaviors:[{type:'drag',plane:'XZ',rail}]})
  }
  car('rock',5,1,2,true)
  car('crate',2,1,2,true)
  car('log',1,2,2,true)
  car('shunt-a',0,1,2,false)
  car('shunt-b',2,3,3,false)
  car('shunt-c',2,0,3,false)
  car('shunt-d',1,4,3,false)
  car('shunt-e',4,4,2,false)
  level.objects=[...cars,...level.objects.filter(o=>o.physics.type==='fixed'&&o.id!=='rail-bed')]
}
