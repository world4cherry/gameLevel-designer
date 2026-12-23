import {assert,eq,json,hash,o,root,save,lines,dir} from './rt-base.mjs'
import {offsetCheck,telemetry} from './rt-observe.mjs'
const seal=json(dir+'/seal.json')

const name=lines(o.log+'/delay.log')[0]
assert(/^evidence\/dispatch-delay-[\w-]+$/.test(name)&&!seal.preexisting.includes(name.slice(9)));const rows=[]
for(let i=0;i<8;i++){
 const file=o.work+'/'+name+'/'+i+'.json',x=json(file),mode=['normal','all','normal','all','normal','all','first','outgoing'][i]
 eq([x.mode,x.hold,x.browser],[mode,mode==='normal'?0:20,seal.edge])
 const t=telemetry(x,true)
 if(mode==='all'){assert(x.error.includes('sampling budget exhausted'));eq(x.commands,[]);assert(x.samples>=2)}
 else{
  eq(x.commands.map(y=>y.type),mode==='normal'?['touchStart','touchEnd','touchStart','touchEnd']:['touchStart','touchEnd'])
  if(mode==='outgoing'){
   assert(x.error.includes('event-time offset'));assert.throws(()=>offsetCheck(x.input[0],4))
  }else{eq(x.error,undefined);offsetCheck(x.input[0],4)}
  if(mode==='first'){eq(x.samples,2);eq(t.skipped,1)}
 }
 rows.push({index:i,hash:hash(file),mode,seed:x.seed,error:x.error,samples:x.samples,dispatch:x.dispatch.length,...t})
}
save(dir+'/controls.json',{at:new Date().toISOString(),script:hash(root+'/rt-controls.mjs'),rows})
console.log(hash(dir+'/controls.json'))
