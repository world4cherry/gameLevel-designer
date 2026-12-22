import {crc32,deflateRawSync,inflateRawSync} from 'node:zlib'
import {posix} from 'node:path'
import assert from 'node:assert/strict'

// Small, flat ZIP32 writer. No host paths, platform metadata, extras, comments
// or clock values. Verify compressed bytes before publishing the staging root.
export function archive(files){
  const data=[],index=[],seen=new Set()
  let offset=0
  assert(files.size>0&&files.size<65535,'E_COUNT')
  for(const name of [...files.keys()].sort()){
    const key=name.toLowerCase()
    assert(!seen.has(key)&&!/[\\:\x00-\x1f]/.test(name)&&!name.startsWith('/')&&
      posix.normalize(name)===name&&!name.split('/').some(p=>!p||/[. ]$/.test(p)),'E_PATH '+name)
    seen.add(key)
    const bytes=files.get(name),filename=Buffer.from(name)
    assert(filename.length<65535&&bytes.length<0xffffffff,'E_SIZE')
    const compressed=deflateRawSync(bytes,{level:9})
    assert(inflateRawSync(compressed).equals(bytes),'E_DEFLATE')
    const head=Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50)
    head.writeUInt16LE(20,4)
    head.writeUInt16LE(0x800,6)
    head.writeUInt16LE(8,8)
    head.writeUInt16LE(33,12) // 1980-01-01
    head.writeUInt32LE(crc32(bytes),14)
    head.writeUInt32LE(compressed.length,18)
    head.writeUInt32LE(bytes.length,22)
    head.writeUInt16LE(filename.length,26)
    const entry=Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50)
    entry.writeUInt16LE(20,4)
    head.copy(entry,6,4,30)
    entry.writeUInt32LE(offset,42)
    index.push(entry,filename)
    data.push(head,filename,compressed)
    offset+=head.length+filename.length+compressed.length
  }
  const central=Buffer.concat(index),end=Buffer.alloc(22)
  assert(offset+central.length+end.length<0xffffffff,'E_ZIP64')
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.size,8)
  end.writeUInt16LE(files.size,10)
  end.writeUInt32LE(central.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...data,central,end])
}

export function auditPublicFile(name,data){
  if(name.endsWith('.glb'))return // exact hashes from the approved catalogue
  const text=data.toString('utf8')
  const normalized=text.replace(/[\\/]+/g,'/')
  // The two upstream packages contain documented Linux installation examples.
  // Their complete, reviewed file trees are digest-pinned before this scan.
  const vendor=name.startsWith('node_modules/')
  if(!vendor&&/\/(?:home|Users|tmp)\/[^/\s]+\/|(?<![\w/-])[a-z]+-\d{2}@\d/i.test(normalized))
    throw Error('E_PRIVATE '+name)
  if(/(?:[a-z]:\/Users\/|[a-z]:\/AI项目|\.gamelevel-review|L0[123]@\d|(?:lab|gallery)@\d|[?&]id=(?:lab|gallery)|\.\.\/(?:production|art-review)\/|\.git\/objects|\.cache\/author-build|WORKSHOP_APPROVED_ORIGIN|__AUTHOR_KIT__|BEGIN [A-Z ]*PRIVATE KEY)/i.test(normalized))
    throw Error('E_PRIVATE '+name)
  // A schema describing steps as an array is public. A populated array
  // containing author actions is not an example we can distribute.
  if(/(?:sourceMappingURL=data:|["']?steps["']?\s*:\s*\[\s*\{|["']?winCondition["']?\s*:\s*\{\s*["']?type["']?\s*:\s*["'])/.test(text)&&!name.startsWith('node_modules/'))
    throw Error('E_EMBEDDED '+name)
}
