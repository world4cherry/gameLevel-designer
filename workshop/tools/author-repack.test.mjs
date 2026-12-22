import {expect,it} from 'vitest'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {authorFiles} from './release-catalog.mjs'

const sha=data=>createHash('sha256').update(data).digest('hex')

it('repackages only unchanged public files, including documents outside the runtime inventory',()=>{
  mkdirSync('.cache',{recursive:true})
  const tmp=mkdtempDisposableSync(resolve('.cache','重打包 检查-'))
  try{
    const root=tmp.path
    const files=new Map(Object.entries(authorFiles).map(([key,path])=>[key,readFileSync(path)]))
    // No actual browser or large catalogue needed for the copy check.
    for(const name of ['runtime','node_modules/playwright','node_modules/playwright-core'])
      files.set(name+'/package.json',Buffer.from('{}'))
    const fixed={}
    for(const [name,data] of files)if(/^(tools|licenses|runtime|node_modules)\//.test(name))
      fixed[name]=[data.length,sha(data)]
    files.set('runtime-manifest.json',Buffer.from(JSON.stringify(fixed)))
    const names=[...files.keys()].sort()
    files.set('CONTENTS.sha256',Buffer.from(names.map(name=>sha(files.get(name))+'  '+name+'\n').join('')))
    for(const [name,bytes] of files){
      mkdirSync(dirname(join(root,name)),{recursive:true})
      writeFileSync(join(root,name),bytes)
    }
    mkdirSync(join(root,'projects'))
    writeFileSync(join(root,'projects','private.txt'),'private notes')
    const run=name=>spawnSync(process.execPath,['tools/pack.mjs',name],{cwd:root,encoding:'utf8',windowsHide:true})
    const ok=run('empty')
    expect(ok.status,ok.stderr).toBe(0)
    const copy=join(root,'bundles','empty')
    for(const [name,bytes] of files)expect(readFileSync(join(copy,name)).equals(bytes),name).toBe(true)
    expect(existsSync(join(copy,'projects'))).toBe(false)
    for(const file of ['README.md','AGENTS.md','docs/TRANSFER.md','tests/author.test.mjs','package-lock.json','package.json','CONTENTS.sha256']){
      const path=join(root,file)
      writeFileSync(path,Buffer.concat([files.get(file),Buffer.from('\n')]))
      const fail=run('changed')
      expect(fail.status,file).toBe(1)
      expect(fail.stderr,file).toContain('E_INTEGRITY')
      expect(existsSync(join(root,'bundles','changed'))).toBe(false)
      writeFileSync(path,files.get(file))
    }
    expect(readdirSync(join(root,'bundles'))).toContain('empty')
  }finally{tmp.remove()}
},30000)
