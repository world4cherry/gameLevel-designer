import type {Level} from '../engine/types'

export function tower():Level {
  return {
    schemaVersion:1,id:'test-tower',revision:1,seed:16,
    scene:{template:'studio@1',gravity:[0,-9.81,0],orbit:{}},
    objects:[
      {id:'base',prefab:'box@1',position:[0,-.2,0],size:[8,.4,7],physics:{type:'fixed',material:'stone'}},
      ...['a','b','c'].map((id,i):Level['objects'][number]=>({
        id,prefab:'box@1',position:[0,i+.5,0],tags:['blocks'],
        physics:{type:'dynamic',pushable:true,stackSurface:true,material:'wood'},
        behaviors:[{type:'drag',plane:'XZ',canPush:true,maxPushForce:20,liftMode:'adaptive'}]
      }))
    ],
    zones:[],winCondition:{type:'hold',seconds:1,child:{type:'all',children:[
      {type:'stack',tag:'blocks',floor:'base'},
      {type:'targetsValid',tag:'blocks',requirePresent:true},
      {type:'allReleased',tag:'blocks'},
      {type:'still',tag:'blocks'}
    ]}},
    onWin:[{type:'showSuccess'}]
  }
}

export function freeTower():Level {
  const level=tower()
  for(const o of level.objects.slice(1)){
    o.behaviors=[{type:'drag',plane:'XZ',gesture:'pushLift',carryHeight:2.8,canPush:true}]
  }
  return level
}
