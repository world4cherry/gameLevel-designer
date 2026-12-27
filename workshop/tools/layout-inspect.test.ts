import {expect,it} from 'vitest'
import type {Level} from '../engine/types'
import {createCamera} from '../player/camera-projection'
import {assistLayout} from './layout-assist'

for(const axis of ['width','height'] as const){
  it.each([[1280,720],[390,844],[360,800],[430,932]])(
    'reviews projected '+axis+' strictly below 44 CSS px at %i×%i',(width,height)=>{
      const level:Level={
        schemaVersion:1,id:'touch',revision:1,seed:1,
        scene:{template:'studio@1',gravity:[0,-9.81,0],camera:'orthographic'},
        objects:[{id:'plate',prefab:'box@1',position:[0,.6,0],physics:{type:'fixed'},
          behaviors:[{type:'click',action:'toggle'}]}],zones:[],
        winCondition:{type:'compare',target:'plate',property:'on',op:'==',value:true},
        onWin:[{type:'showSuccess'}]
      }
      const {camera,fit}=createCamera(level)
      const scale=fit(width,height,false)
      camera.updateMatrixWorld()
      const matrix=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).toArray()
      const obs={projection:{left:0,top:0,width,height,matrix},viewport:{width,height},frames:[],visible:{}}
      for(const px of [43.5,43.9999,43.999999999,44,44.0001,44.5]){
        const span=px/scale
        // The legacy camera looks along (0,-13,-10). Both Y and Z contribute to screen height.
        const side=span*Math.hypot(13,10)/(13+10)
        level.objects[0].size=axis==='width'?[span,1.2,1.2]:[1.2,side,side]
        const result=assistLayout({level,data:new Map(),models:new Map()},undefined,obs)
        const screen=result.initial.models[0].screen!
        expect(screen[axis]).toBeCloseTo(px,10)
        expect(screen[axis==='width'?'height':'width']).toBeGreaterThan(44)
        expect(result.issues,px+' CSS px').toEqual(px<44?
          [{phase:'initial',id:'plate',code:'small-target',severity:'review',evidence:screen}]:[])
      }
    })
}
