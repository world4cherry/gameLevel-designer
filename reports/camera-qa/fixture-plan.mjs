// Private geometry fixture. No production project, revision, resource or answer.
export const viewport=[1280,720]
export const lenses=[
  {key:'old-ortho',camera:'orthographic'},
  {key:'old-perspective',camera:'perspective'},
  {key:'A',camera:'orthographic',profile:'parallel@1'},
  {key:'B',camera:'perspective',profile:'mild@1'},
  {key:'C',camera:'perspective',profile:'natural@1'}
]
export const angles=[
  {key:'front',yaw:0,near:'south',far:'north'},
  {key:'oblique',yaw:-45,near:'southwest',far:'northeast'},
  {key:'side',yaw:90,near:'east',far:'west'},
  {key:'back',yaw:-180,near:'north',far:'south'}
]
export const surfaces=[
  {key:'solid',first:'glass'},
  {key:'glass',first:'glass'},
  {key:'clear',first:'target'},
  {key:'hidden',first:'target'},
  {key:'removed',first:'target'}
]
export const limits={transformM:.00001,linePx:1,endpointPx:.5,ratio:.01}
export const centers={front:[.22,.21,.03]}
export const colors={
  floor:0x7bb7ad,table:0xe3bb85,wall:0xaacbd5,side:0x7aa8b5,
  door:0x245974,target:0xf46848,glass:0x429bef,
  south:0xb51158,north:0x006478,east:0xb51158,west:0x006478,
  southwest:0xb51158,northeast:0x006478
}
export const rulers=[
  ['south',0],['north',180],['east',90],['west',-90],['southwest',-45],['northeast',135]
]
const box=(id,position,size,rotation=[0,0,0])=>({
  id,position,size,rotation,physics:{type:'fixed'},prefab:'box@1'
})
export function levelFor({camera,profile}){
  // Each pair of rulers is physically present at every angle. Nothing is
  // billboarded, scaled, hidden or translated to improve its appearance.
  const objects=[
    box('floor',[0,-.42,0],[7.9,.16,6.9]),
    box('table',[0,-.09,0],[5.75,.18,4.23]),
    box('wall',[0,.57,-3.15],[6.8,1.82,.11]),
    box('side',[-3.34,.57,-1.05],[.12,1.82,4.09]),
    box('doorL',[3.38,.48,-.82],[.09,1.64,.11]),
    box('doorR',[3.38,.48,.82],[.09,1.64,.11]),
    box('doorLintel',[3.38,1.39,0],[.09,.18,1.75]),
    box('target',centers.front,[.49,.42,.43]),
    box('glass',[.22,.57,.03],[1.32,.045,1.32]),
    ...rulers.map(([id,yaw])=>{
      const a=yaw*Math.PI/180
      return box(id,[1.72*Math.sin(a),.014,1.72*Math.cos(a)],[1.1,.028,.23],[0,yaw,0])
    })
  ]
  for(const x of [-1,1])for(const z of [-1,1])
    objects.push(box('foot'+(x>0?'R':'L')+(z>0?'F':'B'),[x*2.57,-.26,z*1.77],[.22,.16,.22]))
  return {
    schemaVersion:1,id:'cameraFixture',revision:1,seed:7,objects,zones:[],
    scene:{template:'studio@1',gravity:[0,-9.81,0],art:'art@1',camera,
      orbit:{minPitch:28,maxPitch:85,minZoom:.75,maxZoom:1.8},
      ...(profile?{framing:{profile,min:[-4,-.5,-3.5],max:[4,3.5,3.5]}}:{})},
    winCondition:{type:'at',target:'target',position:[3,0,0],tolerance:.01},
    onWin:[{type:'showSuccess'}]
  }
}

// Endpoints are local top edges (-1/+1 = opposite sides of the box).
export const edges=[
  ['floor',[-1,1,1],[1,1,1]],['floor',[-1,1,-1],[-1,1,1]],
  ['table',[-1,1,1],[1,1,1]],['table',[1,1,-1],[1,1,1]],
  ['wall',[-1,1,1],[1,1,1]],['wall',[1,-1,1],[1,1,1]],
  ['side',[1,1,-1],[1,1,1]],['side',[1,-1,1],[1,1,1]],
  ['doorL',[-1,-1,1],[-1,1,1]],['doorLintel',[1,1,-1],[1,1,1]]
]
