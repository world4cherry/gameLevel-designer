// Distributed with the public kit only. Do not pass the integration working tree to an author.
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {existsSync} from 'node:fs'
if(existsSync(new URL('./kit-launch.mjs',import.meta.url))){
  await import('./kit-launch.mjs')
}else{
const base=fileURLToPath(new URL('../',import.meta.url))
const data=resolve(base,'data'),evidence=resolve(base,'selfcheck'),kit=resolve(base,'public')
const [op,...args]=process.argv.slice(2)
const commands={author:'author.mjs',validate:'cli.mjs',compose:'compose.mjs',choose:'catalog/choose.mjs',
  preview:'serve.mjs',hash:'hash.mjs'}
if(!Object.hasOwn(commands,op)) throw Error('Use '+Object.keys(commands).join(' | '))
const run=spawnSync(process.execPath,['--permission','--allow-fs-read='+base,'--allow-fs-write='+data,
  '--allow-fs-write='+evidence,resolve(kit,commands[op]),...args],{
  stdio:'inherit',cwd:op==='preview'?kit:base,env:{...process.env,NODE_OPTIONS:'',SHOWCASE:'0',
    LEVELS:resolve(op==='preview'&&args[0]==='--check'?evidence:data,'levels'),CATALOG:resolve(kit,'catalog')}
})
if(run.error) throw run.error
process.exitCode=run.status??1
}
