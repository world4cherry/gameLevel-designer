// Run from workshop after npm ci. The package itself contains no Git metadata.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,existsSync,writeFileSync,realpathSync,renameSync,lstatSync} from 'node:fs'
import {dirname,join,resolve,relative,isAbsolute} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {tsImport} from 'tsx/esm/api'
import {buildCatalog,authorFiles} from './release-catalog.mjs'
import {buildPlayers} from './release-players.mjs'
import {buildTools} from './release-tools.mjs'
import {archive,auditPublicFile} from './author-archive.mjs'

const {file,tree,manifest,sha,json}=await tsImport('../workbench/catalog/manifest.ts',import.meta.url)
const {schemas,dependencies}=await tsImport('./kit-materials.ts',import.meta.url)
const record=value=>JSON.stringify(value,null,2)+'\n'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:8*1024*1024})
function source(candidate){
  const branch=git('branch','--show-current').trim()
  const commit=git('rev-parse','HEAD').trim()
  const dirty=!!git('status','--porcelain','--untracked-files=all')
  assert(branch==='main'&&(candidate||!dirty),'E_SOURCE require clean main or --candidate on main')
  assert.equal(realpathSync('..'),realpathSync(git('rev-parse','--show-toplevel').trim()),'E_ROOT')
  const paths=git('ls-files','-z','--cached','--others','--exclude-standard','--',
    'author','author-player','player','capabilities','contracts','engine','tools','workbench',
    'package.json','package-lock.json','tsconfig.json','../art-review/catalog/choose.mjs').split('\0').filter(Boolean)
  const inputs=new Map(paths.map(p=>[relative(resolve('..'),resolve(p)).replaceAll('\\','/'),file(p)]))
  return {branch,commit,dirty,inputs:manifest(inputs).hash,lock:sha(file('package-lock.json'))}
}

export function options(args){
  const {values:{version,out,candidate=false}}=parseArgs({args,options:{
    version:{type:'string'},out:{type:'string'},candidate:{type:'boolean'}}})
  assert(version&&out&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-rc\.[1-9]\d*)?$/.test(version)&&
    (!candidate||version.includes('-rc.')),'E_USAGE --version X.Y.Z[-rc.N] --out <new directory> [--candidate]')
  const dest=resolve(out)
  assert(!existsSync(dest),'E_EXISTS '+dest)
  const base=dirname(dest)
  assert(realpathSync.native(base)===base&&lstatSync(base).isDirectory(),'E_PATH output parent')
  const rel=relative(resolve('..'),dest).replaceAll('\\','/')
  assert(isAbsolute(rel)||rel.startsWith('../')||rel.startsWith('.cache/'),'E_OUTPUT use .cache or an external directory')
  return {version,dest,candidate}
}

async function assemble(root,version){
  const runtime=join(root,'runtime')
  const expected=new Set()
  function put(name,bytes){
    const f=join(root,name)
    mkdirSync(dirname(f),{recursive:true})
    writeFileSync(f,bytes,{flag:'wx'})
    expected.add(name)
  }
  for(const [name,src] of Object.entries(authorFiles)){
    assert.equal(lstatSync(src).nlink,1,'E_LINK '+src)
    if(name==='package.json'||name==='package-lock.json'){
      const pkg=json(file(src))
      pkg.version=version
      if(pkg.packages)pkg.packages[''].version=version
      put(name,record(pkg))
    }else put(name,file(src))
  }
  const lock=json(file(join(root,'package-lock.json')))
  const app=json(file(join(root,'package.json')))
  assert.deepEqual(Object.keys(lock.packages).sort(),['',...Object.keys(dependencies).map(id=>'node_modules/'+id)].sort(),'E_LOCK packages')
  assert.deepEqual(Object.keys(app.dependencies),['playwright'],'E_LOCK direct dependencies')
  assert(!app.devDependencies&&!app.optionalDependencies&&!app.peerDependencies,'E_LOCK unexpected dependencies')
  assert.deepEqual(app.dependencies,lock.packages[''].dependencies,'E_LOCK author')
  for(const [id,digest] of Object.entries(dependencies)){
    const prefix='node_modules/'+id
    const group=tree(prefix)
    assert.equal(manifest(group).hash,digest,'E_DEPENDENCY '+id)
    const v=json(group.get('package.json')).version
    assert(v===lock.packages[prefix].version&&(!app.dependencies[id]||v===app.dependencies[id]),'E_LOCK '+id)
    for(const [p,bytes] of group)put(prefix+'/'+p,bytes)
  }
  for(const f of ['tools/hash.mjs','contracts/registry.json',...schemas.map(n=>'contracts/'+n)])
    put('runtime/'+f,file(f))
  const audit=buildCatalog(runtime)
  const pins=json(file('tools/intake-pins.json'))
  for(const f of [...Object.keys(pins),'choose.mjs','pins.json'])
    expected.add(relative(root,resolve(runtime,'catalog',f)).replaceAll('\\','/'))
  for(const row of json(file(join(runtime,'catalog/assets.json'))).assets)
    expected.add('runtime/catalog/objects/'+row.sha256+'.glb')
  await buildPlayers(runtime)
  await buildTools(runtime)
  for(const f of ['tools/serve','tools/compose','tools/kit','tools/replay','contracts/author','contracts/cli'])
    expected.add('runtime/'+f+'.mjs')
  function player(dir){
    const assets=tree(join(runtime,dir))
    assert(assets.size===3&&assets.has('index.html'),'E_PLAYER '+dir)
    const html=assets.get('index.html').toString()
    for(const f of assets.keys()){
      if(f!=='index.html')assert(/^assets\/[\w-]+\.(js|css)$/.test(f)&&html.includes('/'+f),'E_PLAYER '+f)
      expected.add('runtime/'+dir+'/'+f)
    }
    const {tsv,hash}=manifest(assets)
    put('runtime/'+dir+'.tsv',tsv)
    return hash
  }
  const players={release:player('dist'),observe:player('dist-test')}
  assert.notEqual(players.release,players.observe,'E_PLAYER identical modes')
  put('runtime/kit.json',record({schemaVersion:1,scope:'local',players,budget:{}}))
  put('runtime/package.json',record({name:'level-runtime',type:'module',version,private:true}))
  const entries=tree(root)
  assert.deepEqual(new Set(entries.keys()),expected,'E_SCOPE unlisted or missing release files')
  const fixed={}
  for(const [name,bytes] of entries){
    auditPublicFile(name,bytes)
    if(/^(runtime|node_modules|tools|licenses)\//.test(name))fixed[name]=[bytes.length,sha(bytes)]
  }
  put('runtime-manifest.json',record(fixed))
  entries.set('runtime-manifest.json',file(join(root,'runtime-manifest.json')))
  const contents=[...entries.keys()].sort().map(p=>sha(entries.get(p))+'  '+p+'\n').join('')
  put('CONTENTS.sha256',contents)
  entries.set('CONTENTS.sha256',Buffer.from(contents))
  assert.deepEqual(tree(root),entries,'E_CHANGED staging')
  const protocols=manifest(new Map([...entries].filter(([p])=>p.startsWith('runtime/contracts/')&&p.endsWith('.json')))).hash
  return {entries,players,audit,protocols,authorLock:sha(entries.get('package-lock.json')),
    pins:sha(file('tools/intake-pins.json')),contents:sha(contents)}
}

async function main(){
  assert.equal(process.versions.node.split('.')[0],'24','E_NODE build on Node 24')
  const {version,dest,candidate}=options(process.argv.slice(2))
  const origin=source(candidate)
  const stage=mkdtempSync(join(dirname(dest),'.building-author-'))
  console.log('staging',stage)
  const name='AI-Level-Authoring-v'+version
  const {entries,...summary}=await assemble(join(stage,name),version)
  const zip=archive(entries)
  const bytes=zip.length,sha256=sha(zip)
  const write=(p,b)=>writeFileSync(join(stage,p),b,{flag:'wx'})
  write(name+'.zip',zip)
  assert.equal(sha(file(join(stage,name+'.zip'))),sha256,'E_WRITE')
  write('SHA256SUMS',sha256+'  '+name+'.zip\n')
  const data={schemaVersion:1,version,state:candidate?'engineering-candidate':'built-pending-review',origin,
    node:process.version,npm:process.env.npm_config_user_agent??null,platform:process.platform,
    arch:process.arch,zlib:process.versions.zlib,sha256,bytes,files:entries.size,...summary}
  assert.deepEqual(source(candidate),origin,'E_CHANGED source')
  write('build.json',record(data))
  assert(!existsSync(dest),'E_EXISTS '+dest)
  renameSync(stage,dest)
  console.log(record(data))
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  await main()
