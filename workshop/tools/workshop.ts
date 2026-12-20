import {runTests,report} from './runs'
import {production,guardOutput} from './production'
import {uniqueOptions} from './replay-core'
import {publish} from './publish'
import {findCapabilities,editObjects,capabilityReferences} from '../contracts/author'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

const kit=import.meta.url.endsWith('.mjs')
const root=kit?'data/levels':'../production/levels'
if(kit)process.env.CATALOG=resolve('public/catalog')
const [command,...args]=process.argv.slice(2)
const print=(data:unknown)=>{if(data!==undefined)console.log(JSON.stringify(data,null,2))}
const json=(path:string)=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
async function main(){
  if(!command||command==='--help'||command==='help'){
    console.log(`npm run workshop -- <command>
list [category] [term] | refs <level.json> | edit <level.json> <edits.json> <new-file>
init|restore --from <revision-dir> --out <new-dir>
diff --from <revision-dir> --to <revision-dir> | validate --dir <revision-dir>
preview|screenshot --id <id> --revision <n> [--levels <dir>] (screenshot: --width --height)
test --id <id> --revision <n> [--levels <dir>] [--mode mouse|touch|both] [--seed <n>] [--case solution|author|all]
test --all --approved <approval-sha256>
test --all [--scope current|history|sample|lab|gallery] [--mode both|touch|mouse] [--levels <dir>]
report --run evidence/suite-...
build (--scope <scope> | --id <id> --revision <n>) [--levels <dir>]`)
    return
  }
  if(command==='refs'&&args.length===1)return print(capabilityReferences(json(args[0])))
  if(command==='list'&&args.length<=2&&!args.some(v=>v.startsWith('--')))return print(findCapabilities(...args))
  if(command!=='test')uniqueOptions(args)
  if(command==='edit'&&args.length===3){
    const [source,edits,out]=args
    guardOutput(resolve(out))
    const next=editObjects(json(source),json(edits))
    writeFileSync(out,JSON.stringify(next,null,2)+'\n',{flag:'wx'})
    return print({out,id:next.id,revision:next.revision})
  }
  if(['init','validate','diff','restore'].includes(command))return print(await production(command,args))
  if(['build','preview','screenshot'].includes(command))return print(await publish(command,args,root))
  if(command==='test'){
    process.env.LEVELS=root
    await runTests(args,root)
    return
  }
  if(command==='report'&&args.length===2&&args[0]==='--run'){
    report(args[1])
    return
  }
  throw Error('E_COMMAND /command '+command)
}
main().catch(e=>{console.error(String(e));process.exitCode=1})
