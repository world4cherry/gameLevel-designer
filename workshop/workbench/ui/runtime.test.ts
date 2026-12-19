import { describe,expect,it,vi,afterEach } from 'vitest'
import { api, fit, frameKey, readFrame, sizes } from './runtime'

describe('验收工作台试玩视口',()=>{
  it.each([0,1,2,3])('保留预设 %i 的内部尺寸，缩放后不越界',v=>{
    const [x,y]=sizes[v]
    expect(fit(x+30,y+30,v)).toEqual({w:x,h:y,scale:1})
    for(const [width,height] of [[320,700],[600,500],[360,360],[1920,400],[0,0]]){
      const {w,h,scale}=fit(width,height,v)
      expect([w,h]).toEqual([x,y])
      expect(w*scale).toBeLessThanOrEqual(width+1e-6)
      expect(h*scale).toBeLessThanOrEqual(height+1e-6)
      expect(scale).toBeGreaterThanOrEqual(0)
      expect(scale).toBeLessThanOrEqual(1)
    }
  })
  it('仅接受当前模式下唯一的版本，拒绝缺失、重复和非法键',()=>{
    for(const diagnose of [false,true]){
      const path=diagnose?'/diagnose/':'/'
      const url=new URL('http://localhost'+path+'?id=L01&v=4')
      expect(frameKey(url,diagnose)).toBe('L01@4')
      expect(frameKey(url,!diagnose)).toBe('')
      for (const search of ['?v=1','?id=L01','?id=L02&v=2&v=4','?id=L01&id=L02&v=1','?id=L01&v=0','?id=L01&v=01','?id=../L01&v=1']) {
        url.search=search
        expect(frameKey(url,diagnose)).toBe('')
      }
    }
  })
  it('同页切关期间清除就绪状态，拒绝把错误页面标为就绪',()=>{
    const doc={location:new URL('http://localhost/?id=L01&v=4'),contentType:'text/html',
      querySelector:(q:string)=>q.startsWith('canvas'),body:{textContent:'{"error":"无法加载"}'}}
    const frame={contentDocument:doc} as unknown as HTMLIFrameElement
    expect(readFrame(frame,false)).toEqual({key:'L01@4',ready:true,error:''})
    doc.location.search='?id=L02&v=4'
    doc.querySelector=()=>false
    expect(readFrame(frame,false)).toEqual({key:'L02@4',ready:false,error:''})
    doc.contentType='application/json'
    expect(readFrame(frame,false).error).toBe('无法加载')
    expect(readFrame(null,false).ready).toBe(false)
  })
})

describe('工作台接口',()=>{
  afterEach(()=>{vi.unstubAllGlobals()})
  it('写入使用工作台请求头，服务失败保留原错误',async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({error:'旧页面冲突'},{status:409}))
      .mockResolvedValueOnce(Response.json({mode:'演练'}))
    vi.stubGlobal('fetch',fetch)
    await expect(api('decision',{key:'L01@4'})).rejects.toThrow('旧页面冲突')
    expect(fetch).toHaveBeenCalledWith('/api/decision',expect.objectContaining({
      method:'POST',cache:'no-store',headers:{'X-Workbench':'1','Content-Type':'application/json'}
    }))
    await expect(api('state')).resolves.toEqual({mode:'演练'})
  })
})
