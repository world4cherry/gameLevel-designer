import type { Sim } from '../../engine/world'
import type { Detail } from '../../capabilities/rules'
import type { diagnostics } from '../../player/diagnostics'
import type { bindView } from '../../player/stage'
import type { controls } from '../../player/input'
import { readFrame } from '../ui/runtime'

type RenderView = ReturnType<NonNullable<ReturnType<typeof bindView>['observe']>>
export type Snapshot = Pick<RenderView, 'screen'|'visible'|'grab'|'projection'|'viewReady'|'framing'> & {
  frames: Sim['frames']
  input: ReturnType<typeof controls>['samples']
  diagnostics: ReturnType<ReturnType<typeof diagnostics>['read']>
  detail: Detail|null
  presentation: {active:boolean; elapsed:number}
  gesture:string
  rendered:number
  ready:boolean
  tick:number
  dt:number
  seed:number
  paused:boolean
}

type Source = (mode: -2) => Snapshot

// A restart can replace the observer on the very same window and URL.
export function connect(frame:HTMLIFrameElement|null, key:string) {
  const state = readFrame(frame,true)
  const win = frame?.contentWindow as (Window & { observe?:Source }) | null
  const doc = frame?.contentDocument
  if (!state.ready || state.key!==key || !doc || !win?.observe) return
  return {doc,observe:win.observe}
}

export function sameFrame(sample:Snapshot, key:string) {
  const {id,revision}=sample.diagnostics
  return sample.ready && id+'@'+revision===key && sample.frames.at(-1)?.tick===sample.tick
}

// A paused simulation can still have a new CSS viewport or camera. Only
// expose coordinates from the paint that supplied the current projection.
export function matches(sample:Snapshot, key:string) {
  if(!sameFrame(sample,key))return false
  const {viewReady,framing,projection:p}=sample
  if(viewReady===undefined && framing===undefined)return true // Legacy camera.
  if(!viewReady || !framing || framing.tick!==sample.tick || framing.draw!==sample.rendered)return false
  const {viewport:v,matrix}=framing
  return v.width>0 && v.height>0 && v.width===p.width && v.height===p.height &&
    v.left===p.left && v.top===p.top && matrix.length===16 && p.matrix.length===16 &&
    matrix.every((x,i)=>Number.isFinite(x) && x===p.matrix[i])
}

// Render counters stop during pause and the success dialog. A frozen scene at
// any other time must not appear as a stream of fresh identical measurements.
export function freshness() {
  let render=-1, changed=0
  return (sample:Pick<Snapshot,'paused'|'presentation'|'rendered'|'viewReady'>, now:number)=>{
    if(sample.viewReady===false)return false
    if(sample.rendered!==render || sample.paused || sample.presentation.active) changed=now
    render=sample.rendered
    return now-changed<=500
  }
}

export function nativeCollision(doc:Document) {
  const layer=doc.getElementById('physics-overlay')
  const button=layer?.nextElementSibling
  if(layer && button?.tagName==='BUTTON') return {layer,button:button as HTMLButtonElement}
}

// Never forward a stale "resume" to a new scene or to a replay button.
export function command(doc:Document, action:'pause'|'step'|'resume') {
  const dialog=doc.querySelector('dialog[open]')
  const pause=doc.querySelector<HTMLButtonElement>('#pause')
  if(action==='pause') {
    if (!dialog && pause && !pause.disabled) pause.click()
    return
  }
  const resume=dialog?.querySelector<HTMLButtonElement>('#action')
  if(resume?.textContent!=='继续') return
  if(action==='resume') resume.click()
  else {
    const step=dialog?.querySelector<HTMLButtonElement>('#step')
    if(step && !step.hidden) step.click()
  }
}
