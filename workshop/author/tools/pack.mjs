// Re-export only the author distribution. Never recurse over the source checkout.
import {copyFileSync,mkdirSync,renameSync,mkdtempSync,existsSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {root,verify,folder,normal,json,hash} from './files.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {constants} from 'node:fs'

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
  const files=[...publicFiles,...Object.keys(json(join(root,'runtime-manifest.json')))].sort()
  const stage=mkdtempSync(join(dest,'.building-'))
  const rows=[]
  for(const file of files){
    const src=normal(join(root,file)),target=join(stage,file)
    mkdirSync(dirname(target),{recursive:true})
    copyFileSync(src,target,constants.COPYFILE_EXCL)
    const data=readFileSync(target)
    if(!data.equals(readFileSync(src)))throw Error('E_COPY '+file)
    rows.push(hash(data)+'  '+file)
  }
  writeFileSync(join(stage,'CONTENTS.sha256'),rows.join('\n')+'\n',{flag:'wx'})
  if(kit.digest!==verify().digest)throw Error('E_CHANGED 请重新打包')
  renameSync(stage,out)
  console.log(JSON.stringify({directory:out,files:rows.length+1,kitHash:kit.digest},null,2))
}catch(error){
  process.exitCode=1
  console.error(error.message)
}
