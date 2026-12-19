import {it,expect} from 'vitest'
import {validateArt} from './art'
const level={objects:[{id:'item',behaviors:[{}]}]}
const layout={schemaVersion:1,title:'展示',task:'移开',credit:'CC0',palette:{sky:'#ffffff',accent:'#ffffff',base:'#ffffff'},navigation:[{label:'物品',revision:1}],assets:[{id:'demo/hat@1',license:'CC0-1.0',sha256:'0'.repeat(64),bytes:128}],placements:[{asset:'demo/hat@1',bind:'item',extent:1,pivot:'base',position:[0,0,0],yaw:0}]}
it('accepts a local anchored asset',()=>expect(()=>validateArt(layout,level)).not.toThrow())
it('validates bounded procedural models with unique bindings and no external dependencies',()=>{
 const part={shape:'box',at:[0,0,0],size:[1,.5,1],color:'#cde123'}
 const model={bind:'item',parts:[part]}
 const data={...layout,assets:[],placements:[],models:[model],navigation:[{id:'next',label:'测试',revision:1}]}
 validateArt(data,level)
 for(const overrides of [
  {models:[model,model]},{placements:layout.placements,assets:layout.assets},
  {models:[{...model,bind:'unknown'}]},{models:[{...model,parts:[{...part,script:'alert(1)'}]}]},
  {models:[{...model,parts:[{...part,size:[0,0,0]}]}]},
  {models:[model,{parts:Array(600).fill(part)}]},
  {navigation:[{id:'../external',label:'bad',revision:1}]}
 ])expect(()=>validateArt({...data,...overrides},level)).toThrow('Art')
})
it('requires a model binding even for a motion target without input behaviors',()=>{
 const target={objects:[{id:'item'}],onWin:[{motion:{target:'item'}}]}
 expect(()=>validateArt(layout,target)).not.toThrow()
 const decorative={...layout,placements:[{...layout.placements[0],bind:undefined}]}
 expect(()=>validateArt(decorative,target)).toThrow('Art /placements E_MISSING onWin motion target item')
})
it.each<[string,(x:any)=>void]>([
 ['markup in title',a=>a.title='<script>alert(1)</script>'],['control in label',a=>a.navigation[0].label='bad\nlabel'],
 ['missing permission',a=>a.assets[0].license='unknown'],['remote source',a=>a.assets[0].url='https://example.org'],['missing model',a=>a.placements[0].asset='demo/other@1'],['missing target',a=>a.placements[0].bind='x'],['invisible gameplay object',a=>delete a.placements[0].bind],['invalid size',a=>a.placements[0].extent=-3],['duplicate ID',a=>a.assets.push(a.assets[0])],['path traversal',a=>a.assets[0].id='../file'],['bad hash',a=>a.assets[0].sha256='bad'],['unknown version',a=>a.schemaVersion=2]
])('blocks %s',(_,fn)=>{const x=structuredClone(layout);fn(x);expect(()=>validateArt(x,level)).toThrow('Art')})
