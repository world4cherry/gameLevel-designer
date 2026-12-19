import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'

export const sha=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex')

// Same ordering and bytes as tools/hash.mjs, without modifying the evidence tree.
export function manifest(data:Map<string,Buffer>) {
  if(!data.size) throw Error('E_EMPTY 清单无内容')
  const lines=[...data.keys()].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(name=>{
    if(/[\t\r\n\\:]/.test(name)||name.split('/').some(part=>!part||part==='.'||part==='..'))
      throw Error('E_PATH 清单路径无效')
    const bytes=data.get(name)!
    return sha(bytes)+'\t'+bytes.length+'\t'+name+'\n'
  })
  const tsv=lines.join('')
  return {tsv,hash:sha(tsv)}
}

export function file(path:string) {
  const full=resolve(path)
  if(!lstatSync(full).isFile()||realpathSync(full)!==full) throw Error('E_PATH 仅允许普通文件')
  return readFileSync(full)
}
export function tree(root:string) {
  const result=new Map<string,Buffer>()
  function visit(folder:string){
    const dir=resolve(root,folder)
    if(realpathSync(dir)!==dir||!lstatSync(dir).isDirectory()) throw Error('E_PATH 目录不可用')
    for(const item of readdirSync(dir,{withFileTypes:true})){
      const name=folder+item.name
      if(item.isDirectory()) visit(name+'/')
      else result.set(name,file(resolve(root,name)))
    }
  }
  visit('')
  return result
}

export const json=(bytes:Buffer)=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))
