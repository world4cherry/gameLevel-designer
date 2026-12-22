import {build} from 'esbuild'
import {writeFileSync,mkdirSync} from 'node:fs'
import {dirname} from 'node:path'

// Only the standalone CLI is an independent entry point. All verification,
// replay, capture, protocol and asset logic is compiled from the main tree.
export async function buildTools(out){
  const result=await build({
    entryPoints:{
      'contracts/author':'contracts/author.ts',
      'contracts/cli':'contracts/cli.ts',
      'tools/kit':'tools/author-kit.ts',
      'tools/compose':'tools/compose.ts',
      'tools/replay':'tools/replay.ts'
    },
    outdir:out,bundle:true,write:false,metafile:true,platform:'node',format:'esm',target:'node24',
    define:{__AUTHOR_KIT__:'true'},minifySyntax:true,external:['playwright','./serve.mjs'],
    outExtension:{'.js':'.mjs'},
    banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url)"}
  })
  for(const row of Object.values(result.metafile.outputs)){
    for(const [source,{bytesInOutput}] of Object.entries(row.inputs)){
      if(bytesInOutput&&/^tools\/(suites\.json|handoff.*\.ts|kit(-task|-repair|-compose)?\.ts)$/.test(source))
        throw Error('E_INTERNAL unexpected author dependency '+source)
    }
  }
  for(const file of result.outputFiles){
    if(/H10_COMPOSE|WORKSHOP_APPROVED_(?:ORIGIN|NAV)|\.\.\/production\/levels|\.\.\/art-review\/catalog|__AUTHOR_KIT__/.test(file.text))
      throw Error('E_INTERNAL private command or legacy path '+file.path)
    mkdirSync(dirname(file.path),{recursive:true})
    writeFileSync(file.path,file.contents,{flag:'wx'})
  }
}
