declare const __AUTHOR_KIT__: boolean
type Entry = {id:string,revision:number,label:string}
type Navigation = {schemaVersion:1,defaultKey:string,entries:Entry[]}
const validId=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/
const key=(e:Entry)=>e.id+'@'+e.revision

function navigation(data:unknown):Navigation {
  const n=data as Navigation
  if(n?.schemaVersion!==1||!Array.isArray(n.entries)||!n.entries.length||Object.keys(n).length!==3)
    throw Error('导航版本或范围无效')
  const seen=new Set<string>()
  for(const [index,e] of n.entries.entries()){
    if(typeof e?.id!=='string'||!validId.test(e.id)||!Number.isSafeInteger(e.revision)||
       e.revision<1||e.revision>2147483647||typeof e.label!=='string'||!e.label.trim()||
       Object.keys(e).length!==3||seen.has(key(e)))
      throw Error('导航项无效或重复 /entries/'+index)
    seen.add(key(e))
  }
  if(!seen.has(n.defaultKey))throw Error('导航默认关不在本组范围内')
  return n
}

export async function selectLevel(response:Response,query:URLSearchParams,initial?:string[],required=false){
  let group:Navigation|undefined
  if(response.redirected)throw Error('导航 navigation.json 不允许重定向')
  const legacy=response.status===200&&response.headers.get('X-Navigation-Mode')==='legacy'
  if(legacy&&(await response.text()).trim())throw Error('旧档标记与外置导航冲突')
  if(legacy||initial&&(response.status===404||response.status===204)){
    if(required||query.has('nav')||response.headers.get('X-Navigation-Required')==='1')
      throw Error('缺少本组导航 navigation.json')
  }else{
    if(response.status!==200)throw Error('无法读取本组导航 navigation.json '+response.status)
    let data:unknown
    try{data=await response.json()}catch{throw Error('导航 navigation.json 格式错误')}
    group=navigation(data)
  }
  if(group&&(query.getAll('id').length!==query.getAll('v').length||query.getAll('id').length>1))
    throw Error('关卡地址须指定唯一的 ID 和修订')
  const first=group?.defaultKey.split('@')??initial
  const id=query.get('id')??first?.[0]??(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'':'lab'),v=query.get('v')??first?.[1]??'1'
  if(!validId.test(id)||!/^\d+$/.test(v))throw Error('关卡地址无效')
  if(group&&!group.entries.some(e=>key(e)===id+'@'+v))throw Error('关卡或修订不在本组范围内 '+id+'@'+v)
  return {id,v,group}
}

export function showGroup(nav:HTMLElement,group:Navigation,id:string,v:string,required:boolean){
  const index=group.entries.findIndex(e=>key(e)===id+'@'+v)
  nav.classList.add('external')
  nav.replaceChildren(...group.entries.map((e,i)=>{
    const a=document.createElement('a')
    a.href='?id='+e.id+'&v='+e.revision+(required?'&nav=1':'')
    a.textContent=e.label
    if(index===i){
      a.className='active'
      a.setAttribute('aria-current','page')
    }
    return a
  }))
  nav.children[index].scrollIntoView({block:'nearest',inline:'nearest'})
  return '第 '+String(index+1).padStart(2,'0')+' 关'
}
