import {EventEmitter} from 'node:events'
import {createServer} from 'node:http'
import {describe,it,expect} from 'vitest'

const runtimePath='./serve.mjs',sitePath='../author/tools/site.mjs'
const runtime=await import(runtimePath),site=await import(sitePath)

class Binding extends EventEmitter {
  ports:number[]=[]
  closed=0
  constructor(public port:number,readonly outcomes:(number|string)[]=[],readonly host='127.0.0.1'){super()}
  address(){return {address:this.host,port:this.port}}
  close(){this.closed++;queueMicrotask(()=>this.emit('close'))}
  listen(port:number,address:string){
    expect(address).toBe(this.address().address)
    this.ports.push(port)
    const result=this.outcomes.shift()??50880
    queueMicrotask(()=>{
      if(typeof result==='string')return this.emit('error',Object.assign(Error(result),{code:result}))
      this.port=result
      this.emit('listening')
    })
  }
}

describe.each([['runtime',runtime],['standalone site',site]])('%s',(_, {browserReady})=>{
  function start(b:Binding,requested=0){
    const ready=browserReady(b,requested)
    b.emit('listening')
    return ready
  }
  it('rebinds dynamic 6666 before navigation, including one busy replacement',async()=>{
    const b=new Binding(6666,['EADDRINUSE'])
    await start(b)
    expect(b.closed).toBe(1)
    expect(b.ports).toEqual([0,0])
    expect(b.port).toBe(50880)
  })
  it('checks every consecutive system allocation on the same address',async()=>{
    const b=new Binding(6665,[6666,6667,6668,6669,6670],'::1')
    await start(b)
    expect(b.closed).toBe(5)
    expect(b.ports).toEqual([0,0,0,0,0])
    expect(b.port).toBe(6670)
  })
  it.each([443,1719,4190,5060,6000,6566,6679,6697,10080])('replaces restricted port %i',async port=>{
    const b=new Binding(port,[10081])
    await start(b)
    expect(b.ports).toEqual([0])
    expect(b.port).toBe(10081)
  })
  it('keeps explicit ports and usable system allocations, including low Windows ports',async()=>{
    for(const [port,requested] of [[6666,6666],[4183,4183],[4183,0],[10055,0],[50880,0]]){
      const b=new Binding(port)
      await start(b,requested)
      expect(b.closed).toBe(0)
      expect(b.ports).toEqual([])
    }
  })
  it('closes the last restricted listener when the shared retry budget runs out',async()=>{
    const b=new Binding(6666,['EADDRINUSE',...Array(11).fill(6667)])
    await expect(start(b)).rejects.toThrow('E_SERVER /port')
    expect(b.ports).toHaveLength(12)
    expect(b.closed).toBe(12)
  })
  it('propagates an initial permission failure without attempting any replacement',async()=>{
    const b=new Binding(0)
    const ready=browserReady(b)
    const denied=Object.assign(Error('permission denied'),{code:'EACCES'})
    b.emit('error',denied)
    await expect(ready).rejects.toBe(denied)
    expect(b.ports).toEqual([])
    expect(b.closed).toBe(0)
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
    let requests=0
    const s=createServer((_req,res)=>{requests++;res.end('ready')})
    try{
      s.listen(0,'127.0.0.1')
      await browserReady(s)
      const a=s.address()
      if(!a||typeof a==='string')throw Error('missing address')
      expect(a.address).toBe('127.0.0.1')
      expect(a.port).toBeGreaterThanOrEqual(1024)
      expect(requests).toBe(0)
      expect(await (await fetch('http://127.0.0.1:'+a.port)).text()).toBe('ready')
      expect(requests).toBe(1)
    }finally{s.close()}
  })
})

it('starts the exported site on loopback and rejects invalid explicit ports',async()=>{
  const read=(path:string)=>path==='index.html'?Buffer.from('site'):undefined
  await expect(site.serve(read,65536)).rejects.toThrow('E_PORT')
  const server=await site.serve(read)
  try{
    const {hostname,port}=new URL(server.url)
    expect(hostname).toBe('127.0.0.1')
    expect(await (await fetch(server.url)).text()).toBe('site')
    await expect(site.serve(read,Number(port))).rejects.toMatchObject({code:'EADDRINUSE'})
  }finally{server.close()}
})
