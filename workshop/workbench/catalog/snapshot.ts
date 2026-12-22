import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {validate} from '../../contracts/validate'
import {validateArt} from '../../contracts/art'
import {approvedCatalog} from '../../tools/intake-assets'
import {production,verifyDelivery} from '../../tools/production'
import {releaseFiles} from '../../tools/publish'
import type {Approval} from '../../tools/approval'
import {file,json,manifest,sha,tree} from './manifest'

export type Revision=Awaited<ReturnType<typeof snapshot>>
export async function snapshot(levels:string,id:string,revision:number,draft=false,catalog?:string) {
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(id)||!Number.isSafeInteger(revision)||revision<1)
    throw Error('E_ID 关卡或修订格式无效')
  const dir=resolve(levels,id,String(revision)), prefix='levels/'+id+'/'+revision+'/'
  // The experiment is registered explicitly, without authored solutions.
  const experiment=id==='interaction'&&revision===3
  const check=experiment||draft?undefined:catalog?verifyDelivery(dir,{catalog}).info:await production('validate',['--dir',dir])
  if(check&&(!('id' in check)||check.id!==id||check.revision!==revision))throw Error('E_REF 生产版本不符')
  const data=new Map<string,Buffer>()
  function read(name:string){
    const bytes=file(resolve(dir,name))
    if(check&&'files' in check&&check.files.find(row=>row.name===name)?.sha256!==sha(bytes))
      throw Error('E_HASH '+name)
    if(name!=='preview.webp') data.set(prefix+name,bytes)
    return bytes
  }
  const level=json(read('level.json'))
  validate('Level',level)
  if(level.id!==id||level.revision!==revision) throw Error('E_REF level.json 版本不符')
  const art=level.scene.art?json(read('art.json')):undefined
  if(draft&&!art)throw Error('E_MISSING art.json')
  if(art){
    validateArt(art,level)
    const intake=(experiment||draft)&&art.assets.length
      ?approvedCatalog(resolve(catalog??process.env.CATALOG??'../art-review/catalog')):undefined
    for(const asset of art.assets){
      intake?.verify(asset)
      const name='models/'+asset.sha256+'.glb'
      const bytes=file(resolve(levels,'..',name))
      if(asset.bytes!==bytes.length||sha(bytes)!==asset.sha256) throw Error('E_HASH 模型不符')
      data.set(name,bytes)
    }
  }
  const links:string[]=(art?.navigation??[]).map((link:{id?:string,revision:number})=>(link.id??id)+'@'+link.revision)
  const cover=draft&&!existsSync(resolve(dir,'preview.webp'))?undefined:read('preview.webp')
  if(cover&&(cover.subarray(0,4).toString()!=='RIFF'||cover.subarray(8,12).toString()!=='WEBP'))
    throw Error('E_IMAGE preview.webp 封面不可读')
  const delivery=check&&'files' in check?Object.fromEntries(check.files.map(f=>[f.name,f.sha256])):undefined
  return {id,revision,level,art,data,cover,links,delivery,source:check&&'hash' in check?check.hash:'',
    content:manifest(data),coverHash:cover?sha(cover):''}
}

export function pin(path:string,data:string|Buffer) {
  if(!existsSync(path)){
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,data,{flag:'wx'})
  }
  if(!file(path).equals(Buffer.from(data))) throw Error('E_HASH 归档或同修订内容冲突')
}

export function archive(archiveDir:string,items:Map<string,Revision>,playerDir='dist',approval?:Approval){
  const approvedSite=approval?tree(playerDir):undefined
  const player=approvedSite
    ?new Map([...approvedSite].filter(([name])=>name==='index.html'||/^assets\/[\w-]+\.(js|css|wasm)$/.test(name)))
    :new Map(releaseFiles(playerDir).map(name=>[name,file(resolve(playerDir,name))]))
  const published=manifest(player)
  const site=new Map<string,Buffer>(player)
  if(approval&&approvedSite){
    const nav=approvedSite.get('navigation.json')
    if(!nav||!player.has('index.html')||published.hash!==approval.playerHash||sha(nav)!==approval.navigationHash)
      throw Error('E_HASH 批准的导航或正式包不符')
    site.set('navigation.json',nav)
  }
  for(const {data} of items.values()) for(const [name,bytes] of data) site.set(name,bytes)
  const whole=manifest(site)
  if(approvedSite&&manifest(approvedSite).hash!==whole.hash)throw Error('E_HASH 已审站点与运行内容不符')
  const root=resolve(archiveDir,'sites',whole.hash)
  const siteRoot=resolve(root,'site')
  for(const [name,bytes] of site) pin(resolve(siteRoot,name),bytes)
  const verifySite=()=>{
    if(manifest(tree(siteRoot)).hash!==whole.hash) throw Error('E_HASH 正式站文件缺失、变化或含未登记文件')
    for(const [name,expected] of [['site',whole],['player',published],['player-original',published]] as const)
      if(sha(file(resolve(root,name+'.tsv')))!==expected.hash)throw Error('E_HASH 发布清单变化')
    for(const [key,item] of items)
      if(sha(file(resolve(root,'content',key+'.tsv')))!==item.content.hash)throw Error('E_HASH 关卡清单变化')
  }
  pin(resolve(root,'player-original.tsv'),published.tsv)
  pin(resolve(root,'player.tsv'),published.tsv)
  pin(resolve(root,'site.tsv'),whole.tsv)
  for(const [key,item] of items) pin(resolve(root,'content',key+'.tsv'),item.content.tsv)
  verifySite()
  const files=new Map([...site].map(([name,bytes])=>[name,sha(bytes)]))
  return {siteRoot,siteHash:whole.hash,files,playerHash:published.hash,verifySite}
}
