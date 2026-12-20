// Explicit destination selects the offline R10 rehearsal. Never copy a source
// tree, a generated example, editable outputs or local browser profiles.
import {buildSync} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {cpSync,lstatSync,mkdirSync,readFileSync,realpathSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {tsImport} from 'tsx/esm/api'
import assert from 'node:assert/strict'

const [target,budgetFile,...extra]=process.argv.slice(2)
assert(target&&!extra.length,'operator-kit.mjs <new kit directory> [budget.json]')
const root=resolve(target)
assert(realpathSync(dirname(root))===dirname(root),'E_PATH /destination parent')
const budget=budgetFile?JSON.parse(readFileSync(budgetFile,'utf8').replace(/^\uFEFF/,'')):{}
const {auditCatalog}=await tsImport('./intake-assets.ts',import.meta.url)
const {deliveryUsage,guardOutput}=await tsImport('./production.ts',import.meta.url)
guardOutput(root)
deliveryUsage([],0,budget)
const catalog='../art-review/catalog'
const audit=auditCatalog(catalog)
mkdirSync(root)
function copy(from,to=from){
  cpSync(from,resolve(root,to),{recursive:true,errorOnExist:true,force:false,filter:file=>{
    assert(!lstatSync(file).isSymbolicLink(),file)
    return true
  }})
}
function save(name,value){
  writeFileSync(resolve(root,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'})
}
for(const name of ['dist','dist-test','tools/hash.mjs','tools/serve.mjs','node_modules/playwright','node_modules/playwright-core'])copy(name)
for(const name of ['DELIVERY.md','author-run.mjs','kit-launch.mjs'])copy('tools/'+name,name)
for(const name of ['registry.json','README.md',...readdirSync('contracts').filter(x=>x.endsWith('.schema.json'))])
  copy('contracts/'+name,'contracts/'+name)
const pins=JSON.parse(readFileSync('tools/intake-pins.json'))
for(const name of [...Object.keys(pins),'plan.json','choose.mjs'])
  copy(catalog+'/'+name,'catalog/'+name)
const assets=JSON.parse(readFileSync(catalog+'/assets.json')).assets
for(const hash of new Set(assets.map(row=>row.sha256)))
  copy(catalog+'/objects/'+hash+'.glb','catalog/objects/'+hash+'.glb')
copy('tools/intake-pins.json','catalog/pins.json')
for(const [sub,files] of [['lab/1',[]],['gallery/1',['layout']]]){
  for(const name of ['level','solution','acceptance',...files])
    copy('../production/levels/'+sub+'/'+name+'.json','sources/'+sub+'/'+name+'.json')
}
mkdirSync(resolve(root,'public'))
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const origin={commit:git('rev-parse','HEAD'),dirty:!!git('status','--porcelain','--','.','../production','../art-review')||
  !git('ls-files','index.html')}
save('public/origin.json',origin)
save('package.json',{name:'workshop-operator',version:JSON.parse(readFileSync('package.json')).version,type:'module',private:true})
buildSync({entryPoints:['contracts/author.ts','contracts/cli.ts','tools/compose.ts','tools/kit.ts','tools/replay.ts'],
  outbase:'.',outdir:root,bundle:true,platform:'node',format:'esm',target:'node24',external:['playwright'],
  outExtension:{'.js':'.mjs'},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url)"}})
function manifest(directory,out){
  return execFileSync(process.execPath,['tools/hash.mjs',directory,resolve(root,out)],
    {env:{...process.env,CHECK:'0'},encoding:'utf8'}).split(' ')[0]
}
const players={release:manifest(resolve(root,'dist'),'dist.tsv'),observe:manifest(resolve(root,'dist-test'),'dist-test.tsv')}
save('kit.json',{schemaVersion:1,scope:'E03',origin,players,budget,audit})
// public.tsv is deliberately external to the files it inventories.
// Publish the completion manifest only when the measured installation fits.
const pending='public.tsv.pending'
const digest=manifest(root,pending)
const list=readFileSync(resolve(root,pending))
const installation=list.length+list.toString().trimEnd().split('\n').reduce((n,row)=>n+Number(row.split('\t')[1]),0)
deliveryUsage([],installation,budget)
renameSync(resolve(root,pending),resolve(root,'public.tsv'))
console.log(JSON.stringify({root,digest,origin,players,audit,installation,budget},null,2))
