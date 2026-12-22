declare const __AUTHOR_KIT__:boolean
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {validate} from '../contracts/validate'
import {validateArt} from '../contracts/art'
import {composeDraft} from './kit-compose'
const json=(p:string)=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const [dir,mode,...extra]=process.argv.slice(2)
if(!dir||mode && mode!=='--check'||extra.length)throw Error((typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'node tools/compose.mjs <level directory> [--check]':'tsx tools/compose.ts <level directory> [--check]'))
const root=process.env.CATALOG || (typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'catalog':'../art-review/catalog'),index=json(root+'/assets.json').assets
const level=json(join(dir,'level.json')),layout=json(join(dir,'layout.json'))
validate('Level',level)
if(level.scene.art!=='art@1')throw Error('Level /scene/art E_REF')
for(const file of ['Solution','Acceptance'])validate(file,json(join(dir,file.toLowerCase()+'.json')),level)
if(!Array.isArray(layout?.placements))throw Error('Art /placements E_SCHEMA')
const ids=new Set(layout.placements.map((p:any,i:number)=>{
 if(typeof p?.asset!=='string')throw Error('Art /placements/'+i+'/asset E_SCHEMA')
 return p.asset
})),assets=[]
const files=new Map<string,Buffer>()
for(const id of ids){
 const entry=index.find((x:any)=>x.id===id)
 if(!entry)throw Error('E_UNKNOWN_ASSET '+id)
 const {sha256,bytes,license}=entry
 if(license!=='CC0-1.0'||!/^[a-f0-9]{64}$/.test(sha256))throw Error('E_LICENSE '+id)
 const data=readFileSync(`${root}/objects/${sha256}.glb`)
 if(createHash('sha256').update(data).digest('hex')!==sha256||bytes!==data.length)throw Error('E_HASH '+id)
 assets.push({id,sha256,bytes,license});files.set(sha256,data)
}
const art={...layout,assets};validateArt(art,level)
// Mirror the preview server layout. Never silently publish an external draft into production.
const out=join(dir,'art.json'),storage=resolve(dir,'../../../models')
if(resolve(dir)!==resolve(dir,'../..',level.id,String(level.revision)))throw Error('Level /id or /revision E_PATH')
function save(file:string,bytes:Buffer){
 if(existsSync(file)){if(!readFileSync(file).equals(bytes))throw Error('E_IMMUTABLE: add new revision '+file)}
 else if(mode==='--check')throw Error('E_MISSING '+file)
 else writeFileSync(file,bytes,{flag:'wx'})
}
const data=Buffer.from(JSON.stringify(art,null,2)+'\n')
if(!(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__)&&process.env.H10_COMPOSE&&mode!=='--check'){
 composeDraft(process.cwd(),dir,level,json(process.env.H10_COMPOSE),process.env.ATTEMPT!,process.env.KIT_HASH!,data,files)
}else{
 if(mode!=='--check')mkdirSync(storage,{recursive:true})
 for(const [hash,b] of files)save(`${storage}/${hash}.glb`,b)
 save(out,data)
}
console.log(dir,assets.length,'assets',Array.from(files.values()).reduce((n,b)=>n+b.length,0),'bytes')
