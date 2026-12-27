import {expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {inspectGuides,publicNames,publicSource,verifySnippets} from './author-docs.mjs'

it('checks both entry routes and the actual catalogue, protocol and geometry fragments',()=>{
  const r=inspectGuides(publicSource,publicNames)
  expect(r.routes).toHaveLength(6)
  expect(r.capabilities).toHaveLength(29)
  expect(r.examples.some(x=>x.inline&&x.kind==='player-site')).toBe(true)
  expect(r.samples['docs/LAYOUT.md#inline']).toHaveLength(6)
  const assets=JSON.parse(readFileSync('../art-review/catalog/assets.json','utf8'))
  expect(verifySnippets(r.samples,assets).scene.framing.profile).toBe('mild@1')
})
it('refuses missing guides, broken local links, anchors and unreviewed commands',()=>{
  expect(()=>inspectGuides(publicSource,publicNames.filter(n=>n!=='AGENTS.md'))).toThrow('E_GUIDE_LIST')
  for(const [extra,err] of [['[bad](docs/missing.md)','E_GUIDE_LINK'],
    ['[bad](docs/TESTING.md#unknown)','E_GUIDE_ANCHOR'],
    ['```sh\nnode tools/level.mjs unregistered\n```','unknown example'],
    ['`node tools/level.mjs unknown`','unknown example'],
    ['{"steps":[{"type":"click"}]}','E_EMBEDDED']]){
    expect(()=>inspectGuides(n=>publicSource(n)+(n==='README.md'?'\n'+extra+'\n':''),publicNames)).toThrow(err)
  }
})
