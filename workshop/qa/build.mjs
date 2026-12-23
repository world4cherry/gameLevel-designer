// Private QA build. Never build into dist, dist-test or distribution directories.
import {build} from 'vite'
import {mkdtempSync,mkdirSync} from 'node:fs'
mkdirSync('evidence',{recursive:true})
const outDir=mkdtempSync('evidence/controlled-')
await build({mode:'observe',define:{'import.meta.env.CT_INTERNAL':'true'},build:{outDir,emptyOutDir:false}})
console.log(outDir)
