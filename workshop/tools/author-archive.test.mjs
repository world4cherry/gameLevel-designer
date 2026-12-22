import {expect,it} from 'vitest'
import {inflateRawSync,crc32} from 'node:zlib'
import {archive,auditPublicFile} from './author-archive.mjs'

it('writes a sorted ZIP32 with fixed fields and matching CRC and offsets',()=>{
  const a=Buffer.from('笔记'),b=Buffer.from('🎮\n')
  const entries=[['说明.md',a],['assets/test.txt',b]]
  const zip=archive(new Map(entries))
  expect(archive(new Map(entries.reverse()))).toEqual(zip)
  const end=zip.length-22
  expect(zip.readUInt32LE(end)).toBe(0x06054b50)
  expect(zip.readUInt16LE(end+10)).toBe(2)
  let i=zip.readUInt32LE(end+16),start=0
  for(const [name,content] of entries){
    expect(zip.readUInt32LE(i)).toBe(0x02014b50)
    expect(zip.readUInt32LE(i+42)).toBe(start)
    expect(zip.readUInt32LE(start)).toBe(0x04034b50)
    expect(zip.readUInt16LE(start+12)).toBe(33)
    expect(zip.readUInt32LE(i+16)).toBe(crc32(content))
    const size=zip.readUInt32LE(i+20),n=zip.readUInt16LE(i+28)
    expect(zip.subarray(i+46,i+46+n).toString()).toBe(name)
    start+=30+n
    expect(inflateRawSync(zip.subarray(start,start+size))).toEqual(content)
    start+=size
    i+=46+n
  }
  expect(i).toBe(end)
  expect(start).toBe(zip.readUInt32LE(end+16))
})
it('rejects directory traversal, aliases, drive names and duplicate case',()=>{
  for(const p of ['.','../x','/x','x/../y','C:/x','x\\y','x.','a//b','x/','X'])
    expect(()=>archive(new Map([['x',Buffer.alloc(0)],[p,Buffer.alloc(0)]]))).toThrow('E_PATH')
})
it('rejects embedded attempts and private values without rejecting protocol descriptions',()=>{
  for(const value of ['{"steps":[{"type":"down"}]}','{steps: [{target:"a"}]}',
    'L03@6','../production/levels','file:///C:/Users/guest','sourceMappingURL=data:text/plain,',
    JSON.stringify({path:'C:\\Users\\guest\\private'}),'/home/runner/work/result.json','hidden-17@3'])
    expect(()=>auditPublicFile('examples.txt',Buffer.from(value))).toThrow()
  auditPublicFile('Solution.schema.json',Buffer.from('{"steps":{"type":"array"}}'))
  auditPublicFile('catalog/assets.json',Buffer.from('{"id":"polyhaven/food-apple-01@1"}'))
})
