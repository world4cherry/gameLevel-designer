import {createServer,type IncomingMessage} from 'node:http'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {createCatalog} from './catalog'
import {trackDisplay} from './catalog/ct-display'
import {file,tree,json,sha,manifest} from './catalog/manifest'
import {createStore} from './records/store'
import {listen,privateIP,send,shareHost,siteFile,legacyNavigation} from './share/host'
import type {ApprovedOptions} from './catalog/approved'
import {archives} from './share/archive'
import type {Entry,Mode} from './shared/types'

export type Settings=ApprovedOptions&{
  home:string;port:number;mode:Mode;runs:string[];qa:string[];drafts?:string[];gates?:string
  shareIP?:string;sharePort?:number;revision?:number
  ctSummary?:string;ctSha256?:string
}

export function readGates(path?:string){
  if(!path)return ()=>['缺少正式必验清单']
  const input=file(path)
  const rows=json(input)
  return (entry:Entry)=>{
    try{
      if(sha(file(path))!==sha(input))return ['必验清单已变化，请重新登记']
      const matching=rows.filter((r:any)=>r.key===entry.key&&r.contentHash===entry.contentHash&&r.playerHash===entry.playerHash)
      const row=matching[0]
      if(matching.length!==1||!row||!Array.isArray(row.checks)||!row.checks.length)return ['缺少本版的必验清单']
      const required=['M0','M1','M2','D01','D02','D03','T03']
      return [...required.filter(id=>!row.checks.some((c:any)=>c.id===id)).map(id=>'未登记 '+id),
        ...row.checks.flatMap((c:any)=>c.id&&c.result==='通过'&&typeof c.evidence==='string'&&c.evidence.trim()?[]:['未通过或缺证据 '+String(c.id)])]
    }catch{return ['无法核验正式必验清单']}
  }
}
export async function readPost(req:IncomingMessage,origin:string){
  if(req.headers.origin!==origin||req.headers['x-workbench']!=='1'||req.headers['content-type']!=='application/json')
    throw Error('请从本机工作台提交')
  const chunks:Buffer[]=[]
  let length=0
  for await(const chunk of req){
    length+=chunk.length
    if(length>120000)throw Error('提交内容太长')
    chunks.push(chunk)
  }
  try{return JSON.parse(Buffer.concat(chunks).toString())}catch{throw Error('提交内容无法解析')}
}
export async function startDesk(settings:Settings){
  const {home,mode,port,runs,qa,drafts,shareIP,sharePort,revision}=settings
  if(shareIP&&!privateIP(shareIP))throw Error('请使用本机局域网 IPv4 地址')
  const ui=tree('dist-desk')
  if(!ui.has('index.html'))throw Error('请先运行 npm run desk:build')
  const sourceCommit=settings.approved===undefined?execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim():undefined
  const {approved,seal,reissue,reason,compare,author,registry}=settings
  const c=await createCatalog({archiveDir:resolve(home,'archive'),runs,qa,drafts,sourceCommit,approved,seal,reissue,reason,compare,author,registry})
  const observe=existsSync(resolve(c.observeDir,'index.html'))?tree(c.observeDir):new Map<string,Buffer>()
  if(observe.size&&manifest(observe).hash!==c.entries[0]?.observeHash)throw Error('观测版已变更，请重启')
  for(const [name,bytes] of observe)if(name.startsWith('assets/')&&c.files.has(name)&&c.files.get(name)!==sha(bytes))
    throw Error('同名播放器资源冲突')
  const gates=readGates(settings.gates)
  const display=trackDisplay(c.entries,settings.ctSummary,settings.ctSha256)
  const archive=archives(home)
  const db=createStore({root:home,mode,entries:c.entries,siteHash:c.siteHash,verify:c.verify,canShare:!!shareIP,
    gates,revision,gateHash:settings.gates?sha(file(settings.gates)):undefined})
  const share=shareIP?await shareHost(c,shareIP,sharePort??4191):undefined
  const server=createServer(async(req,res)=>{
    let path=''
    try{
      if(req.headers.host!==new URL(origin).host||req.headers.origin&&req.headers.origin!==origin||
        req.headers['sec-fetch-site']==='cross-site')return send(res,'','仅限本机工作台',403)
      const url=new URL(req.url!,origin)
      path=url.pathname
      const q=(key:string)=>url.searchParams.get(key)??''
      const reply=(data:unknown)=>send(res,'result.json',JSON.stringify(data))
      res.setHeader('Content-Security-Policy',"frame-ancestors 'self'; object-src 'none'; base-uri 'none'")
      if(req.method==='POST'&&path.startsWith('/api/')){
        const body=await readPost(req,origin)
        if(path==='/api/decision')return reply(display(await db.checkedState(await db.decide(body))))
        if(path==='/api/rehearse')return reply(display(await db.checkedState(db.select(body.revision))))
        if(path==='/api/fresh')return reply(display(await db.checkedState(db.fresh())))
        if(path==='/api/share'){
          if(!share)throw Error('未启用局域网试玩，请先按手册配置分享站点')
          const row=db.item(body.key)
          if(row.group!=='current'||!row.playable||row.errors.length)throw Error('请先选择可用的当前候选')
          if(!row.batch||body.batch!==row.batch||row.proof!==body.proof)throw Error('分享版本已变，请刷新后重新核对')
          return reply(await share.urlFor(body.key))
        }
        throw Error('未知操作')
      }
      if(req.method!=='GET')return send(res,'','请求方式不支持',405)
      if(path==='/api/state'){
        if(q('verify'))await c.verify(q('verify'),true)
        return reply(display(await db.checkedState()))
      }
      if(path==='/api/diff')return reply(c.diff(q('from'),q('to')))
      if(path==='/api/archive'||path==='/api/compare'){
        try{
          const record=path==='/api/compare'?db.item(q('key')).comparison:db.exportRecords(q('key'),q('batch')).record
          if(!record)throw Error('没有匹配的旧站')
          const location=await archive.open(record)
          res.writeHead(302,{Location:location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
          return res.end()
        }catch{return send(res,'','无法核验原包，请检查归档清单及对应运行文件。',409)}
      }
      if(path==='/api/export'){
        const data=await db.checkedExport(q('key'),q('batch'))
        res.setHeader('Content-Disposition','attachment; filename="review-'+data.record.batch+'.json"')
        return reply(data)
      }
      if(path==='/api/cover'||path==='/api/evidence'){
        const cover=path==='/api/cover'
        const image=cover?c.cover(q('key')):c.evidence(q('ref'))
        if(!image)return send(res,'','图片不可用',404)
        return send(res,cover?'cover.webp':'evidence.png',image)
      }
      if(path==='/desk'||(path==='/'&&!url.search)){
        res.writeHead(302,{Location:'/desk/'})
        return res.end()
      }
      if(path.startsWith('/desk/')){
        const name=path.slice(6)||'index.html'
        if(ui.has(name))return send(res,name,ui.get(name)!)
      }else if(path==='/diagnose/'||path==='/'||path==='/diagnose/index.html'){
        const key=(!url.search&&c.entries[0]?.submission?.defaultKey)||q('id')+'@'+q('v')
        if(!db.item(key).playable)throw Error('版本不可用')
        if(path==='/')return send(res,'index.html',siteFile(c,'index.html'))
        const html=observe.get('index.html')
        if(!html)throw Error('观测版未就绪')
        return send(res,'index.html',html)
      }else{
        const name=path.slice(1)
        if(c.files.has(name))return send(res,name,siteFile(c,name))
        if(name==='navigation.json')return legacyNavigation(res)
        if(c.draftFiles.has(name))return send(res,name,c.draftFiles.get(name)!)
        const asset=name.replace(/^diagnose\//,'')
        if(/^assets\/[\w.-]+\.(js|css|wasm)$/.test(asset)&&observe.has(asset))return send(res,asset,observe.get(asset)!)
      }
      return send(res,'','没有该文件',404)
    }catch(e){
      const msg=e instanceof Error&&/[\u3400-\u9fff]/.test(e.message)&&!/[A-Za-z]:[\\/]/.test(e.message)
        ?e.message:'版本或资源不可用，请核对后重试'
      send(res,'error.json',JSON.stringify({error:msg}),409)
    }
  })
  let origin:string
  try{origin=await listen(server,'127.0.0.1',port)}
  catch(error){share?.server.close();throw error}
  return {server,origin,share,db,c,close(){server.close();share?.server.close();archive.close()}}
}
