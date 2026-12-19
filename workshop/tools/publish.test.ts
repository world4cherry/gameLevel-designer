import {afterEach,beforeEach,expect,it} from 'vitest'
import {cpSync,mkdirSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {publish,releaseFiles,siteIndex} from './publish'

const html='<script type="module" src="/assets/index-A.js"></script><link rel="stylesheet" href="/assets/index-B.css">'
const entry='const d=["assets/gallery-X.js","assets/gallery-Y.css"];await import("./gallery-X.js");fetch("/level.json");canvas.dataset.ready="1"'
const files=['index.html','assets/index-A.js','assets/index-B.css','assets/gallery-X.js','assets/gallery-Y.css']
let tmp:ReturnType<typeof mkdtempDisposableSync>
const put=(name:string,text:string)=>writeFileSync(join(tmp.path,name),text)
beforeEach(()=>{
  mkdirSync('.cache',{recursive:true})
  tmp=mkdtempDisposableSync(resolve('.cache','publish-'))
  mkdirSync(join(tmp.path,'assets'))
  put('index.html',html)
  put(files[1],entry)
  put(files[2],'body{}')
  put(files[3],'import {x} from "./index-A.js"')
  put(files[4],'.gallery{}')
})
afterEach(()=>tmp.remove())

it('A07.4 follows Vite preload, lazy imports and their back references',()=>{
  expect(releaseFiles(tmp.path).sort()).toEqual([...files].sort())
})
it.each([
  ['assets/extra-test.js','console.log(1)','E_ASSET'],
  ['other.html','diagnostics','E_ASSET'],
  ['assets/index-A.js',entry+';Object.assign(window,{observe:()=>{}})','E_RELEASE'],
  ['assets/gallery-X.js','fetch("/acceptance.json")','E_RELEASE'],
  ['assets/index-A.js',entry+';import("./lost.js")','E_MISSING'],
  ['assets/index-A.js',entry+';let css="assets/lost.css"','E_MISSING'],
  ['index.html',html.replace('index-A.js','index-missing.js'),'E_MISSING'],
  ['index.html',html+'<script src="/tests.js"></script>','E_RELEASE']
])('A07.4 rejects mixed or incomplete release %s (#%#)',(file,data,code)=>{
  put(file,data)
  expect(()=>releaseFiles(tmp.path)).toThrow(code)
})
it('A07.4 includes only bundled default lab links in site navigation',()=>{
  const a='<a href="?id=lab&v=1">单球</a>',b='<a href="?id=lab&v=2">双球</a>'
  expect(siteIndex(a+b,[{id:'lab',revision:1}])).toBe(a)
  expect(siteIndex(a+b,[{id:'lab',revision:1},{id:'lab',revision:2}])).toBe(a+b)
  expect(siteIndex(a+b,[{id:'L01',revision:4}])).toBe('')
})
it.each([['other','1','id'],['lab','2','revision']])('A07.2 checks %s@%s against arbitrary --levels roots',async(id,rev,field)=>{
  const dir=join(tmp.path,'external')
  cpSync('../production/levels/lab/1',join(dir,id,rev),{recursive:true})
  await expect(publish('build',['--levels',dir,'--id',id,'--revision',rev],'.')).rejects.toThrow('E_REF /level.json/'+field)
})
