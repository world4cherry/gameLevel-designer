import type { Item } from '../shared/types'

export function initialItem(items:Item[],search:string) {
  const keys=new URLSearchParams(search).getAll('key')
  if(!keys.length)return items.find(item=>item.key===item.submission?.defaultKey)??items.find(item=>item.group==='current')??items[0]
  if(keys.length!==1 || !keys[0])return
  return items.find(item=>item.key===keys[0])
}

export function shareLink({key,batch,proof}:Item){
  return api<{url:string}>('share',{key,batch,proof})
}

export function playerUrl(item:Item,diagnose=false){
  if(!item.playable)return ''
  return (diagnose?'/diagnose/':'/')+'?'+new URLSearchParams({
    id:item.id,v:String(item.revision),...(item.submission?{nav:'1'}:{})
  })
}

export const sizes = [[390, 844], [360, 800], [430, 932], [1280, 720]] as const

export function fit(width: number, height: number, preset: number) {
  const [w,h] = sizes[preset]
  const scale = Math.max(0, Math.min(1, width/w, height/h))
  return {w,h,scale}
}

export async function request(path: string, data?: unknown, signal?: AbortSignal) {
  const response = await fetch('/api/' + path, {
    ...(data == null ? {} : {
      method:'POST',
      headers:{'Content-Type':'application/json','X-Workbench':'1'},
      body:JSON.stringify(data)
    }),
    cache:'no-store', signal
  })
  if (!response.ok) {
    const message = await response.json().catch(()=>null)
    throw Error(message?.error || '服务响应异常，状态码 ' + response.status)
  }
  return response
}

export async function api<T>(path:string, data?:unknown, signal?:AbortSignal):Promise<T> {
  return (await request(path,data,signal)).json()
}

export function explain(error:unknown) {
  return error instanceof TypeError ? '无法连接本机工作台，请检查服务后重试' :
    error instanceof Error ? error.message : '请求失败，请重试'
}

// The player can use history.pushState without reloading the document.
export function frameKey(location: URL | Location, diagnose:boolean) {
  const {pathname,search} = location
  if (pathname !== (diagnose ? '/diagnose/' : '/')) return ''
  const q = new URLSearchParams(search)
  const id=q.get('id'), v=q.get('v')
  if (!id || !v || q.getAll('id').length!==1 || q.getAll('v').length!==1 ||
    !/^[\w.-]+$/.test(id) || !/^[1-9]\d*$/.test(v)) return ''
  return id+'@'+v
}

export type Frame = {key:string, ready:boolean, error:string}

export function readFrame(node:HTMLIFrameElement|null, diagnose:boolean):Frame {
  const doc=node?.contentDocument
  if (!doc || doc.location.href==='about:blank') return {key:'',ready:false,error:''}
  const key=frameKey(doc.location,diagnose)
  if (doc.contentType && doc.contentType!=='text/html') {
    let error=diagnose?'观测版不可用，请检查构建和服务':'正式版加载失败，请检查版本和服务'
    try{error=JSON.parse(doc.body?.textContent||'').error||error}catch{/* Use the mode-specific hint. */}
    return {key,ready:false,error}
  }
  const ready=!!doc.querySelector('canvas[data-ready="1"]')
  const dialog=doc.querySelector('dialog[open]')
  const error=!key ? '播放器地址与当前模式不符' :
    !ready && dialog ? dialog.querySelector('p')?.textContent || '游戏载入失败' : ''
  return {key,ready,error}
}
