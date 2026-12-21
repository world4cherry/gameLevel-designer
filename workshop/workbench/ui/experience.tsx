import { opinionFields as topics, type Experience } from '../shared/types'
const measurements=[
  ['operations','操作数'],['attempts','有效尝试'],['undo','撤销次数'],['reset','重置次数'],['seconds','用时（秒）']
] as const
const guidance='单关 10–30 秒仅供观察，不影响验收。'

export function readExperience(data:FormData,key:string):Experience|undefined{
  const value=(name:string)=>String(data.get(name)??'').trim()||null
  const opinions={} as Experience['opinions']
  for(const topic of topics)opinions[topic]=value(topic)
  const result:Experience={key,source:'负责人手记',opinions,device:value('device'),
    operations:null,attempts:null,undo:null,reset:null,seconds:null}
  let recorded=!!result.device||Object.values(opinions).some(Boolean)
  for(const [name,label] of measurements){
    const raw=value(name)
    if(raw===null)continue
    const n=Number(raw)
    if(!Number.isFinite(n)||n<0||name!=='seconds'&&!Number.isSafeInteger(n))
      throw Error(label+'填写有误，未采集请留空')
    result[name]=n
    recorded=true
  }
  if(recorded)return result
}

export function ExperienceFields({levelKey}:{levelKey:string}){
  return <details data-testid="notes">
    <summary>试玩体验 · 八项意见与操作记录（选填）</summary>
    <p>{levelKey} · 负责人手记。未采集请留空，确认零次才填 0。{guidance}</p>
    <label>试玩设备<input name="device" placeholder="设备型号、浏览器、输入方式" maxLength={200}/></label>
    <div className="measurements">
      {measurements.map(([name,label])=><label key={name}>{label}
        <input name={name} type="number" min="0" step={name==='seconds'?'any':'1'} placeholder="未知"/>
      </label>)}
    </div>
    {topics.map(topic=><label key={topic}>{topic}
      <textarea name={topic} rows={2} maxLength={500} placeholder="记录本版实际感受"/>
    </label>)}
  </details>
}

export function ExperienceRecord({record}:{record:Experience}){
  return <details className="experience" data-testid="experience">
    <summary>试玩体验 · {record.key} · {record.source}</summary>
    <p>设备 · {record.device??'未知'}</p>
    <dl>
      {measurements.map(([name,label])=><div key={name}><dt>{label}</dt><dd>{record[name]??'未知'}</dd></div>)}
    </dl>
    <small>{guidance}</small>
    <dl>
      {topics.map(topic=><div key={topic}><dt>{topic}</dt><dd>{record.opinions[topic]??'未知'}</dd></div>)}
    </dl>
  </details>
}
