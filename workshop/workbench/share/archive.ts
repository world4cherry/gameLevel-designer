import {createServer} from 'node:http'
import {resolve} from 'node:path'
import type {Review} from '../shared/types'
import {file,manifest,sha,tree} from '../catalog/manifest'
import {listen,send,legacyNavigation} from './host'

// Replay old runtime bytes on an isolated loopback origin. Serve only bytes
// already checked against the archived hashes, not current build fallbacks.
export function archives(home:string){
  const hosts=new Map<string,Promise<{close:()=>void;origin:string}>>()
  async function open(record:Pick<Review,'key'|'siteHash'|'contentHash'|'playerHash'>){
    const {siteHash,key,contentHash,playerHash}=record
    if(!siteHash||!/^([a-f0-9]{64})$/.test(siteHash)||!/^[-\w.]+@[1-9]\d*$/.test(key))throw Error('缺少原版归档标识')
    const folder=resolve(home,'archive/sites',siteHash)
    const data=tree(resolve(folder,'site'))
    if(manifest(data).hash!==siteHash||sha(file(resolve(folder,'site.tsv')))!==siteHash)
      throw Error('原版站点归档不完整')
    for(const [path,expected] of [['player.tsv',playerHash],['content/'+key+'.tsv',contentHash]] as const){
      const list=file(resolve(folder,path))
      if(sha(list)!==expected)throw Error('原版清单不匹配')
      for(const row of list.toString().trimEnd().split('\n')){
        const [hash,size,name]=row.split('\t'),bytes=data.get(name)
        if(!bytes||bytes.length!==Number(size)||sha(bytes)!==hash)throw Error('归档文件与决定不匹配')
      }
    }
    const [id,v]=key.split('@')
    if(!data.has('levels/'+id+'/'+v+'/level.json'))throw Error('缺少原始关卡')
    if(!hosts.has(siteHash)){
      const server=createServer((req,res)=>{
        const path=new URL(req.url!,'http://127.0.0.1').pathname
        const name=path==='/'?'index.html':path.slice(1)
        const bytes=data.get(name)
        if(req.method==='GET'&&!bytes&&name==='navigation.json')return legacyNavigation(res)
        if(req.method!=='GET'||!bytes)return send(res,'','未归档的文件',404)
        send(res,name,bytes)
      })
      hosts.set(siteHash,listen(server,'127.0.0.1',0).then(origin=>({origin,close:()=>server.close()})))
    }
    const host=await hosts.get(siteHash)!
    return host.origin+'/?id='+id+'&v='+v+(data.has('navigation.json')?'&nav=1':'')
  }
  return {open,close(){for(const host of hosts.values())void host.then(h=>h.close(),()=>{})}}
}
