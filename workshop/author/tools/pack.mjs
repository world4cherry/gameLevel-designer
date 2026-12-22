// Re-export only the author distribution. Never recurse over the source checkout.
import {readFileSync,writeFileSync,mkdirSync,renameSync,mkdtempSync,existsSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {root,verify,folder,normal,json,hash} from './files.mjs'

const docs=['ASSETS','CAPABILITIES','EXPORT','INTERACTION','LAYOUT','LEVEL-DESIGN','LEVEL-FORMAT',
  'LIMITATIONS','QUICKSTART','TESTING','TRANSFER','TROUBLESHOOTING','VISUAL-QUALITY']
const publicFiles=['.gitattributes','.gitignore','package.json','package-lock.json','README.md','AGENTS.md',
  'runtime-manifest.json','tests/author.test.mjs',...docs.map(n=>'docs/'+n+'.md')]
const [name='author-kit',...extra]=process.argv.slice(2)
try{
  if(extra.length||!/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(name))throw Error('npm run pack -- <name>')
  const kit=verify()
  const dest=folder(root,'bundles')
  const out=join(dest,name)
  if(existsSync(out))throw Error('E_EXISTS 请改用未占用的包名')
  // Reproduce the previously verified distribution, including non-runtime files.
  // This checks local consistency, not the provenance of the original ZIP.
  const contentsPath=join(root,'CONTENTS.sha256')
  const contents=readFileSync(normal(contentsPath))
  const fixed=json(join(root,'runtime-manifest.json'))
  const files=[...publicFiles,...Object.keys(fixed)].sort()
  const digests=new Map(files.map(file=>[file,Object.hasOwn(fixed,file)?
    fixed[file][1]:hash(readFileSync(normal(join(root,file))))]))
  const expected=Buffer.from(files.map(file=>digests.get(file)+'  '+file+'\n').join(''))
  if(!contents.equals(expected))throw Error('E_INTEGRITY 工具包与原清单不一致，请从已核验的 ZIP 重新解压')
  const stage=mkdtempSync(join(dest,'.building-'))
  for(const file of files){
    const src=normal(join(root,file)),target=join(stage,file)
    const data=readFileSync(src)
    if(hash(data)!==digests.get(file))throw Error('E_CHANGED '+file)
    mkdirSync(dirname(target),{recursive:true})
    writeFileSync(target,data,{flag:'wx'})
    if(!data.equals(readFileSync(target)))throw Error('E_COPY '+file)
  }
  writeFileSync(join(stage,'CONTENTS.sha256'),contents,{flag:'wx'})
  if(kit.digest!==verify().digest||!contents.equals(readFileSync(normal(contentsPath))))
    throw Error('E_CHANGED 请重新打包')
  renameSync(stage,out)
  console.log(JSON.stringify({directory:out,files:files.length+1,kitHash:kit.digest},null,2))
}catch(error){
  process.exitCode=1
  console.error(error.message)
}
