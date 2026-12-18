// Authoring recipes only. The runtime reads exported data and never runs this file.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const names=['书房','餐点','车站','弹珠','花房','静物']
const navigation=names.map((label,i)=>({label,revision:i+1}))
const prop=(name,x,z,extent,yaw=0,y=0)=>({asset:name,position:[x,y,z],extent,yaw,pivot:'base'})
const table=(name,depth=1.65)=>({...prop(name,0,0,8,0,.25),stretch:[1,.52,depth],pivot:'top',bind:'floor'})
const cargo=(name,extent,yaw=0,y=-.575)=>({...prop(name,0,0,extent,yaw,y),bind:'payload'})
const layouts=[
 ['kenney-furniture','Kenney   /   Furniture','小熊的书桌','将小熊拖出条纹区',['#e9deca','#b39472','#f68431'],[
 table('table'),cargo('bear',1.39,-12),prop('lamp-round-table',-3,-2.4,1.93),prop('books',-1.82,-2.36,1.12,12),prop('plant-small1',2.86,-2.42,1.53),prop('laptop',1.54,-2.37,1.34,-12),prop('radio',-2.91,2.42,1.26,18),prop('books',2.68,2.58,1.13,-16)]],
 ['kenney-food','Kenney   /   Food','午间小食铺','将汉堡拖出条纹区',['#f4d4bc','#ffdca6','#db5423'],[
 cargo('burger-cheese-double',1.43,-14),prop('fries',-2.77,-2.36,1.62,10),prop('soda',2.86,-2.38,1.91,-12),prop('bottle-ketchup',-1.55,-2.72,1.12),prop('bottle-musterd',-1.01,-2.76,1.06),prop('donut-sprinkles',-2.98,2.39,1.24),prop('donut-chocolate',-1.8,2.72,.89),prop('waffle',2.39,2.56,1.26,15),prop('strawberry',3.19,2.0,.64,-12),prop('strawberry',1.53,2.67,.52,14)]],
 ['kenney-train','Kenney   /   Train','列车出库','将机车拖出条纹区',['#c9dedd','#748f87','#ffcc48'],[
 cargo('train-locomotive-a',1.57,68),...[-2.45,2.45].map(z=>({...prop('railroad-straight',0,z,7.96,90,-.02),pivot:'top'})),prop('train-carriage-coal',-2.79,-2.45,1.76,90),prop('train-carriage-wood',-.92,-2.45,1.76,90),prop('train-carriage-container-blue',.98,-2.45,1.76,90),prop('train-carriage-tank',2.76,-2.45,1.76,90),prop('train-electric-city-a',-2.73,2.51,2.04,90),prop('train-electric-city-b',-.64,2.51,2.04,90),prop('train-electric-city-c',1.47,2.51,2.04,90)]],
 ['kenney-marble','Kenney   /   Marble','弹珠乐园','将弹珠拖出条纹区',['#dcd9f7','#9988c4','#ffad25'],[
 cargo('marble-center-butterfly-high',1.23),...[-3,-1.5,0,1.5,3].map(x=>prop('straight',x,2.58,1.5,90)),prop('fan-standing-two',-2.8,-2.47,1.82),prop('tree-large',2.96,-2.31,2.1),prop('tree',1.94,-2.6,1.48),prop('banner-high',-.35,-2.71,1.85)]],
 ['quaternius','Quaternius   /   House Interior','窗边花房','将盆栽拖出条纹区',['#d6e5d0','#ccb894','#ff9045'],[
 table('table-round-large'),cargo('houseplant-1',1.47,14),prop('houseplant-4',-3.02,-2.35,2.13),prop('houseplant-3',-1.78,-2.14,1.31),prop('houseplant-5',2.54,-2.28,2.34),prop('light-desk',-2.9,2.34,1.38,24),prop('plate-1',2.38,2.36,1.38),prop('fork',1.42,2.38,1.15,6),prop('spoon',3.31,2.35,1.22,-7)]],
 ['polyhaven','Poly Haven   /   Still Life','木桌上的果实','将苹果拖出条纹区',['#ded8c9','#b59979','#d7a253'],[
 table('wooden-table-02',1.4),cargo('food-apple-01',1.27),prop('potted-plant-04',-2.78,-2.27,2.12),prop('tea-pot',2.43,-2.45,1.93,-60),prop('tea-saucer',2.47,2.18,1.54),prop('tea-cup',2.47,2.18,1.13,60,.095),prop('pen-holder',-3.18,2.06,1.04),prop('pen',-1.75,2.42,1.67,42)]]
]
for(const v of process.argv.slice(2).map(Number)){
 const [pack,credit,title,task,[sky,base,accent],placements]=layouts[v-1]
 const dir=`levels/gallery/${v}`;mkdirSync(dir,{recursive:true})
 function save(name,x){writeFileSync(dir+'/'+name+'.json',JSON.stringify(x,null,2)+'\n',{flag:'wx'})}
 const level=JSON.parse(readFileSync('levels/lab/1/level.json','utf8').replace(/^\uFEFF/,''));level.id='gallery';level.revision=v;level.scene.art='art@1';const payload=level.objects[1]
 Object.assign(payload,{id:'payload',prefab:'box@1',size:[1.15,1.15,1.15],position:[0,2,0]});delete payload.color
 level.zones[0].size=[2.2,3,4.3];save('level',level)
 save('layout',{schemaVersion:1,title,task,credit,palette:{sky,base,accent},navigation,placements:placements.map(p=>({...p,asset:`${pack}/${p.asset}@1`}))})
 const header={schemaVersion:1,levelId:level.id,revision:v,seed:42},steps=[{type:'wait',durationMs:1600,timeoutMs:4000},{type:'down',target:'payload',durationMs:0,timeoutMs:2000},{type:'move',x:296,y:418,durationMs:520,timeoutMs:4000},{type:'up',x:296,y:418,durationMs:0,timeoutMs:2000}]
 save('solution',{...header,timeoutMs:15000,steps:[...steps,{type:'wait',durationMs:1600,timeoutMs:4000}]})
 save('acceptance',{...header,cases:[{id:'held',source:'author',initial:'reset',steps:steps.slice(0,-1),observeMs:1200,expected:{raw:{inZone:0},tolerance:0,settlements:0}}]})
}
