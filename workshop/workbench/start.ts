import {parseArgs} from 'node:util'
import {resolve} from 'node:path'
import {homedir} from 'node:os'
import {spawn} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {startDesk} from './server'

const text={type:'string'} as const
const list={...text,multiple:true} as const
const {values:v}=parseArgs({options:{
  'batch-config':text,'art-project':text,'art-key':text,'art-build':text,
  'ct-summary':text,'ct-sha256':text,
  port:text,home:text,run:list,qa:list,draft:list,gates:text,'share-ip':text,'share-port':text,
  approved:text,seal:text,reissue:text,reason:text,author:text,compare:text,registry:text,
  formal:{type:'boolean'},open:{type:'boolean'},local:{type:'boolean'}
}})
function port(s:string|undefined,n:number){
  if(s===undefined)return n
  if(!/^\d{4,5}$/.test(s)||Number(s)<1024||Number(s)>65535)throw Error('请指定 1024–65535 之间的端口')
  if(Number(s)===4190)throw Error('4190 为浏览器限制端口，请改用 4192')
  return Number(s)
}
async function launch(){
  if(v['batch-config']!==undefined){
    if(!v['batch-config']||Object.keys(v).some(k=>!['batch-config','home','formal','open','port'].includes(k)))
      throw Error('批验仅限本机，不能与其他工作台或分享配置混用')
    const {startBatchDesk}=await import('./batch/server')
    const desk=await startBatchDesk({config:resolve(v['batch-config']),mode:v.formal?'正式':'演练',
      home:resolve(v.home??resolve(homedir(),'.gamelevel-review-batch'))},port(v.port,4198))
    console.log('本机批量验收工作台',desk.url)
    if(v.open&&process.platform==='win32'){
      const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',desk.url],{windowsHide:true,detached:true,stdio:'ignore'})
      child.on('error',()=>console.log('请手动打开 '+desk.url))
      child.unref()
    }
    process.once('SIGINT',desk.close)
    process.once('SIGTERM',desk.close)
    return
  }
  const home=resolve(v.home??resolve(homedir(),v.approved!==undefined?'.gamelevel-review-r10':'.gamelevel-review-cozy'))
  if(v['art-project']!==undefined||v['art-key']!==undefined||v['art-build']!==undefined){
    if(v['ct-summary']!==undefined||v['ct-sha256']!==undefined)throw Error('美术复核不支持受控摘要')
    if(!v['art-key']||!v['art-project']||!v['art-build']||v['share-ip']||v.local||v.approved)
      throw Error('请同时指定 --art-key、--art-project 和 --art-build，美术复核只在本机开放')
    const {startArtDesk}=await import('./art/server')
    const desk=await startArtDesk({home,mode:v.formal?'正式':'演练',project:v['art-project'],
      key:v['art-key'],build:v['art-build']},port(v.port,4192))
    console.log('本机三维样板复核',desk.url)
    if(v.open&&process.platform==='win32'){
      const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',desk.url],{windowsHide:true,detached:true,stdio:'ignore'})
      child.on('error',()=>console.log('请手动打开 '+desk.url))
      child.unref()
    }
    process.once('SIGINT',desk.close)
    process.once('SIGTERM',desk.close)
    return
  }
  let runs:string[]=v.run??[],drafts=v.draft??[]
  if(v.local){
    if(v.approved!==undefined)throw Error('E_ARGS 本机旧版演练配置不能与 --approved 合用')
    if(v.formal)throw Error('本机体验入口仅供演练')
    const path='evidence/desk-cozy-local.json'
    if(!runs.length&&existsSync(path)){
      const profile=JSON.parse(readFileSync(path,'utf8'))
      if(!Array.isArray(profile.runs)||profile.runs.some((p:unknown)=>typeof p!=='string'||!/^evidence\/suite-[\w-]+$/.test(p)))
        throw Error('请核对本地演练报告配置 '+path)
      runs=profile.runs
    }
    drafts=['.cache/m1-review/levels'].filter(dir=>existsSync(dir))
  }
  if(drafts.some(dir=>resolve(dir)===resolve('.cache/m1-yard/levels')))
    console.log('第 6 修订已移入正式候选，忽略旧版调车草稿目录。')
  const desk=await startDesk({home,mode:v.formal?'正式':'演练',runs,qa:v.qa??[],drafts,
    ctSummary:v['ct-summary'],ctSha256:v['ct-sha256'],
    approved:v.approved,seal:v.seal,reissue:v.reissue,reason:v.reason,author:v.author,compare:v.compare,registry:v.registry,
    port:port(v.port,4192),shareIP:v['share-ip'],sharePort:port(v['share-port'],4191),gates:v.gates})
  const url=desk.origin+'/desk/'
  console.log('游戏验收工作台',desk.db.state().mode,url)
  console.log('本机档案',home)
  if(desk.share)console.log('已开启独立局域网试玩站',desk.share.origin,'请从工作台复制具体关卡链接')
  if(v.open&&process.platform==='win32'){
    const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,detached:true,stdio:'ignore'})
    child.on('error',()=>console.log('请手动打开 '+url))
    child.unref()
  }
  const stop=()=>desk.close()
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
}
launch().catch(e=>{
  console.error(e.code==='EADDRINUSE'?'端口已被占用，请核对已运行实例或更换端口':e.message)
  process.exitCode=1
})
