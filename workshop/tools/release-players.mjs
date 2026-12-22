import {build as vite} from 'vite'
import {build as esbuild} from 'esbuild'
import {resolve} from 'node:path'
import {existsSync,readdirSync} from 'node:fs'

// Only invoke from the workshop source directory with a fresh runtime stage.
// Both targets share the player, but the author shell has no history or lab links.
export async function buildPlayers(out){
  const define={__AUTHOR_KIT__:'true'}
  const server=resolve(out,'tools/serve.mjs')
  const targets=[['production','dist'],['observe','dist-test']]
  for(const path of [server,...targets.map(([,name])=>resolve(out,name))]){
    if(existsSync(path))throw Error('E_EXISTS '+path)
  }
  for(const [mode,name] of targets){
    const outDir=resolve(out,name)
    await vite({mode,define,root:resolve('author-player'),publicDir:false,
      configFile:false,envDir:false,build:{
        outDir,emptyOutDir:false,cssCodeSplit:false,modulePreload:false,
        rollupOptions:{output:{inlineDynamicImports:true}}
      }})
    const files=readdirSync(resolve(outDir,'assets'))
    if(files.length!==2||!files.some(f=>f.endsWith('.js'))||!files.some(f=>f.endsWith('.css')))
      throw Error('E_PLAYER expected a single JavaScript and CSS bundle for '+mode)
  }
  await esbuild({entryPoints:['tools/serve.mjs'],outfile:server,define,bundle:true,
    minifySyntax:true,platform:'node',target:'node24',format:'esm'})
}
