import {EventEmitter} from 'node:events'
import {createServer} from 'node:http'
import {it,expect} from 'vitest'

const modulePath='./serve.mjs'
const {browserReady}=await import(modulePath)

class Binding extends EventEmitter {
  ports:number[]=[]
  closed=0
  constructor(readonly port:number,readonly errors:string[]=[]){super()}
  address(){return {address:'127.0.0.1',port:this.port}}
  close(){this.closed++;queueMicrotask(()=>this.emit('close'))}
  listen(port:number,address:string){
    expect(address).toBe(this.address().address)
    this.ports.push(port)
    const code=this.errors.shift()
    queueMicrotask(()=>code?this.emit('error',Object.assign(Error(code),{code})):this.emit('listening'))
  }
}
function start(b:Binding,requested=0){
  const ready=browserReady(b,requested)
  b.emit('listening')
  return ready
}
it('rebinds dynamic 6666 before navigation, including one busy replacement',async()=>{
  const b=new Binding(6666,['EADDRINUSE'])
  await start(b)
  expect(b.closed).toBe(1)
  expect(b.ports).toHaveLength(2)
  expect(b.ports.every(p=>p>=49152&&p<=65535)).toBe(true)
})
it('keeps explicit and high ports unchanged',async()=>{
  for(const [port,requested] of [[6666,6666],[4183,4183],[50880,0]]){
    const b=new Binding(port)
    await start(b,requested)
    expect(b.closed).toBe(0)
    expect(b.ports).toEqual([])
  }
})
it('bounds busy-port retries and propagates other bind failures',async()=>{
  const b=new Binding(6666,Array(20).fill('EADDRINUSE'))
  await expect(start(b)).rejects.toThrow('EADDRINUSE')
  expect(b.ports).toHaveLength(12)
  const c=new Binding(6666,['EACCES'])
  await expect(start(c)).rejects.toThrow('EACCES')
  expect(c.ports).toHaveLength(1)
})
it('serves the same request handler on the final loopback address',async()=>{
  const s=createServer((_req,res)=>res.end('ready'))
  try{
    s.listen(0,'127.0.0.1')
    await browserReady(s)
    const a=s.address()
    if(!a||typeof a==='string')throw Error('missing address')
    expect(a.port).toBeGreaterThanOrEqual(16384)
    expect(await (await fetch('http://127.0.0.1:'+a.port)).text()).toBe('ready')
  }finally{s.close()}
})
