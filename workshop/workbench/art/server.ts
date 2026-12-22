import {createServer} from 'node:http'
import {tree} from '../catalog/manifest'
import {readPost} from '../server'
import {listen,send} from '../share/host'
import {openArt,type ArtOptions} from './review'

export async function startArtDesk(options:ArtOptions,port:number){
  const ui=tree('dist-desk'),session=openArt(options)
  session.state()
  const server=createServer(async(req,res)=>{
    try{
      if(req.headers.host!==new URL(origin).host||req.headers.origin&&req.headers.origin!==origin||
        req.headers['sec-fetch-site']==='cross-site')return send(res,'','仅限本机工作台',403)
      res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
      const url=new URL(req.url!,origin),path=url.pathname
      const reply=(data:unknown)=>send(res,'result.json',JSON.stringify(data))
      if(req.method==='POST'&&path==='/api/art-decision')return reply(session.decide(await readPost(req,origin)))
      if(req.method!=='GET')return send(res,'','不支持该操作',405)
      if(path==='/api/art-state')return reply(session.state())
      if(path==='/api/art-image'){
        const q=url.searchParams
        if(!/^\d+$/.test(q.get('index')??''))throw Error('图像索引无效')
        return send(res,'image.png',session.image(q.get('proof')??'',Number(q.get('index')),q.get('overlay')==='1'))
      }
      if(path.startsWith('/desk/')){
        const name=path.slice(6)||'index.html'
        if(ui.has(name))return send(res,name,ui.get(name)!)
      }
      send(res,'','没有该文件',404)
    }catch(e){
      const error=e instanceof Error&&/[㐀-鿿]/.test(e.message)&&!/[a-z]:[\\/]/i.test(e.message)?
        e.message:'证据已失效，请重新采集并送审'
      send(res,'error.json',JSON.stringify({error}),409)
    }
  })
  const origin=await listen(server,'127.0.0.1',port)
  return {url:origin+'/desk/#art-review',origin,close:()=>{server.close()}}
}
