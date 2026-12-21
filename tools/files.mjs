import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,existsSync,mkdirSync,realpathSync} from 'node:fs'
import {resolve,relative,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

export const root=fileURLToPath(new URL('../',import.meta.url)).replace(/[\\/]$/,'')
export const hash=data=>createHash('sha256').update(data).digest('hex')
export const json=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
export function normal(path,directory=false){
  const s=lstatSync(path)
  if((directory?!s.isDirectory():!s.isFile()||s.nlink!==1)||realpathSync.native(path)!==resolve(path))
    throw Error('E_PATH 需要独立的普通文件或目录 '+path)
  return path
}
export function folder(parent,name){
  const dir=resolve(parent,name)
  if(!existsSync(dir))mkdirSync(dir)
  return normal(dir,true)
}
export function walk(dir,action){
  normal(dir,true)
  for(const ent of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
    const path=resolve(dir,ent.name)
    if(ent.isDirectory())walk(path,action)
    else action(normal(path))
  }
}
export function inventory(){
  const entries={}
  for(const name of ['runtime','licenses','tools','node_modules/playwright','node_modules/playwright-core']){
    walk(resolve(root,name),file=>{
      const bytes=readFileSync(file)
      entries[relative(root,file).split(sep).join('/')]=[bytes.length,hash(bytes)]
    })
  }
  return entries
}
export function verify(){
  if(Number(process.versions.node.split('.')[0])<24)throw Error('E_NODE 需要 Node.js 24 或更新版本')
  if(!existsSync(resolve(root,'node_modules/playwright-core/package.json')))throw Error('E_DEPENDENCY 请在工具包根目录执行 npm ci，或使用含依赖的离线包')
  const expected=json(normal(resolve(root,'runtime-manifest.json')))
  const actual=inventory()
  let bytes=0
  for(const key of new Set([...Object.keys(expected),...Object.keys(actual)])){
    if(!actual[key]||actual[key][1]!==expected[key]?.[1]||actual[key][0]!==expected[key][0])
      throw Error('E_INTEGRITY 运行文件缺失或变化，请恢复原版 '+key)
    bytes+=actual[key][0]
  }
  return {digest:hash(JSON.stringify(actual)),bytes}
}
