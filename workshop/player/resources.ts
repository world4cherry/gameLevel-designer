// A portable release may include public scene data in the document itself.
const block=document.getElementById('local-levels')
const local:Record<string,unknown>|null=block?JSON.parse(block.textContent!):null
export const initial=block?.dataset.first?.split('@')
export async function resource(path:string,signal:AbortSignal){
  signal.throwIfAborted()
  if(!local) return fetch(path,{signal,cache:path==='/navigation.json'?'no-store':'default'})
  if(!Object.hasOwn(local,path))return new Response(null,{status:404})
  const data=local[path]
  if(typeof data==='string')return new Response(Uint8Array.from(atob(data),s=>s.charCodeAt(0)))
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}})
}
