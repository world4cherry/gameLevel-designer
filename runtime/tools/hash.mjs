import {readFileSync,writeFileSync,readdirSync,lstatSync,realpathSync} from 'node:fs'
import {resolve,relative,isAbsolute,sep} from 'node:path'
import {createHash} from 'node:crypto'
const sha=data=>createHash('sha256').update(data).digest('hex')
const [root,out,...paths]=process.argv.slice(2)
const base=resolve(root),rows=new Map()
function visit(file){
 const full=resolve(base,file),name=relative(base,full).split(sep).join('/')
 if(isAbsolute(name)||name.split('/').includes('..')||/[\t\r\n]/.test(name)||lstatSync(full).isSymbolicLink()||realpathSync(full)!==full)throw Error('unsafe path '+name)
 if(lstatSync(full).isDirectory())return readdirSync(full).forEach(child=>visit(resolve(full,child)))
 if(!lstatSync(full).isFile()||full===resolve(out))throw Error('invalid entry '+name)
 const bytes=readFileSync(full);rows.set(name,`${sha(bytes)}\t${bytes.length}\t${name}\n`)
}
for(const p of paths.length?paths:['.'])visit(p)
if(!rows.size)throw Error('empty manifest')
const text=[...rows.keys()].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(k=>rows.get(k)).join('')
if(process.env.CHECK==='1'){
 if(!readFileSync(out).equals(Buffer.from(text)))throw Error('E_HASH: protected tree changed')
}else writeFileSync(out,text)
console.log(sha(text),out)
