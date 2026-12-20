// A07 public rehearsal. Ship the CLI with the same prebuilt players and
// an existing lab fixture. Never include a working tree or private QA files.
import {buildSync} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {chmodSync,cpSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(process.argv.length>2){
  await import('./kit-pack.mjs')
}else{
mkdirSync('../.cache',{recursive:true})
const run=mkdtempSync(resolve('../.cache/operator-')),base=join(run,'author')
console.log(base)
for(const dir of ['tools','public','data/levels','selfcheck','evidence'])mkdirSync(join(base,dir),{recursive:true})
function copy(from,to=from){
  cpSync(from,join(base,to),{recursive:true,errorOnExist:true,force:false,filter:path=>{
    assert(!lstatSync(path).isSymbolicLink(),path)
    return true
  }})
}
function json(name,data){
  writeFileSync(join(base,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
}
for(const path of ['dist','dist-test','tools/serve.mjs','tools/hash.mjs','node_modules/playwright','node_modules/playwright-core'])copy(path)
copy('tools/OPERATOR.md','README.md')
copy('contracts/examples','public/examples')
copy('contracts/README.md','public/contracts.md')
copy('contracts/registry.json','public/registry.json')
copy('../art-review/catalog/assets.json','public/catalog/assets.json')
copy('../production/levels/lab/1','public/levels/lab/1')
json('public/origin.json',{commit:git('rev-parse','HEAD'),dirty:!!git('status','--porcelain','--','.','../production')||
  !git('ls-files','index.html')})
json('package.json',{name:'workshop-operator',version:JSON.parse(readFileSync('package.json')).version,
  type:'module',private:true,scripts:{workshop:'node tools/workshop.mjs'}})
buildSync({entryPoints:['tools/workshop.ts','tools/replay.ts'],bundle:true,platform:'node',
  format:'esm',target:'node24',external:['playwright'],outdir:join(base,'tools'),
  outExtension:{'.js':'.mjs'},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url)"}})
function protect(path){
  if(lstatSync(path).isDirectory())for(const item of readdirSync(path))protect(join(path,item))
  else chmodSync(path,0o444)
}
const protectedPaths=['public','tools','node_modules','dist','dist-test','package.json','README.md']
for(const path of protectedPaths)protect(join(base,path))
console.log(execFileSync(process.execPath,['tools/hash.mjs',base,join(run,'public.tsv'),...protectedPaths],
  {encoding:'utf8',env:{...process.env,CHECK:'0'}}))
}
