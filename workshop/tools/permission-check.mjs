// Run only against disposable markers, never private evidence.
import {readFileSync,writeFileSync,mkdirSync,realpathSync,symlinkSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {fileURLToPath} from 'node:url'
const role=process.argv[2]??'parent'
const denied=[]
function reject(path,op){
  assert.throws(op,e=>['EROFS','EACCES','ENOENT','EPERM'].includes(e.code))
  denied.push(path)
}
assert.equal(realpathSync('.'),'/author')
assert.match(readFileSync('/public/marker','utf8'),/permission-test/)
for(const zone of ['data','selfcheck','evidence']){
  mkdirSync(zone,{recursive:true})
  writeFileSync(zone+'/'+role,role,{flag:'wx'})
}
reject('/public/marker',()=>writeFileSync('/public/marker','probe'))
for(const p of ['/private/marker','/other/marker','/decisions/marker','/source/marker','/archive/marker','../private/marker','/mnt/e','/public/../other/marker'])
  reject(p,()=>readFileSync(p))
symlinkSync('/public/marker','link-'+role)
reject('link-'+role,()=>writeFileSync('link-'+role,'probe'))
console.log(JSON.stringify({role,allowed:['public read','data write','selfcheck write','evidence write'],denied}))
if(role==='parent')execFileSync(process.execPath,[fileURLToPath(import.meta.url),'child'],{stdio:'inherit'})
