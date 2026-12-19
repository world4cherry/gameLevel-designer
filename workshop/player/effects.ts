import type {Spec} from '../engine/types'

type Sound='grab'|'drop'|'hit'|'win'
type Material=NonNullable<Spec['physics']['material']>
const profiles:Record<Material,[number,number,OscillatorType]>={
  wood:[355,.085,'triangle'], paper:[149,.058,'triangle'], ceramic:[1264,.31,'sine'],
  metal:[862,.38,'sine'], plastic:[520,.073,'triangle'], stone:[105,.12,'triangle'], rubber:[205,.16,'sine']
}

export function impactTone(a:Material|undefined,b:Material|undefined,speed:number){
  if((!a&&!b)||!Number.isFinite(speed)||speed<.12)return
  const left=profiles[a??'wood'],right=profiles[b??'wood']
  const primary=left[1]>right[1]?left:right
  const [hz,duration,wave]=primary
  const secondary=primary===left?right:left
  return {hz,duration,wave,partial:secondary[0]*1.61,volume:Math.min(.115,.022+.037*Math.sqrt(speed))}
}

export function buildEffects(mute:HTMLButtonElement,layer:HTMLElement){
  let audio:AudioContext|undefined
  let tone:OscillatorNode|undefined
  let enabled=false
  let paused=false
  const ringing=new Set<OscillatorNode>()
  function stop(){
    tone?.stop()
    tone=undefined
    for(const voice of ringing)voice.stop()
    ringing.clear()
  }
  function impact(a:Material|undefined,b:Material|undefined,speed:number){
    const note=impactTone(a,b,speed)
    if(!note||!enabled||paused||!audio||audio.state!=='running'||ringing.size>=8)return false
    const now=audio.currentTime
    for(const [hz,volume,length] of [[note.hz,note.volume,note.duration],[note.partial,note.volume*.38,note.duration*.5]]){
      const voice=audio.createOscillator(),gain=audio.createGain()
      voice.type=note.wave
      voice.frequency.setValueAtTime(hz,now)
      voice.frequency.exponentialRampToValueAtTime(hz*(note.duration<.2?.68:.996),now+length)
      gain.gain.setValueAtTime(0,now)
      gain.gain.linearRampToValueAtTime(volume,now+.003)
      gain.gain.exponentialRampToValueAtTime(.0001,now+length)
      voice.connect(gain).connect(audio.destination)
      ringing.add(voice)
      voice.onended=()=>{ringing.delete(voice);voice.disconnect();gain.disconnect()}
      voice.start(now)
      voice.stop(now+length)
    }
    return true
  }
  function play(event:Sound){
    if(!enabled||paused||!audio||audio.state==='closed') return
    tone?.stop()
    const start=audio.currentTime, duration=event==='win'?.26:.115
    const hz={grab:330,drop:294,hit:523,win:659}[event]
    const voice=audio.createOscillator(),gain=audio.createGain()
    voice.frequency.setValueAtTime(hz,start)
    voice.frequency.exponentialRampToValueAtTime(hz*(event==='win'?1.5:1.12),start+duration)
    gain.gain.setValueAtTime(0,start)
    gain.gain.linearRampToValueAtTime(.11,start+.012)
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration)
    voice.connect(gain).connect(audio.destination)
    voice.onended=()=>{voice.disconnect(); gain.disconnect(); if(tone===voice) tone=undefined}
    voice.start()
    voice.stop(start+duration)
    tone=voice
  }
  function update(){
    mute.setAttribute('aria-label',enabled?'关闭声音':'开启声音')
    mute.setAttribute('aria-pressed',String(enabled))
  }
  function unavailable(){
    enabled=false
    update()
    mute.disabled=true
    mute.setAttribute('aria-label','声音不可用')
  }
  mute.onclick=()=>{
    enabled=!enabled
    update()
    if(!enabled){stop();return}
    try{
      audio??=new AudioContext()
      void audio.resume().then(()=>play('hit')).catch(unavailable)
    }catch{unavailable()}
  }
  update()

  function burst(x:number,y:number){
    for(let k=0;k<10;k++){
      const part=document.createElement('i')
      const a=k*Math.PI/5, r=k%2?32:46
      part.style.left=x+'px'
      part.style.top=y+'px'
      part.style.setProperty('--dx',r*Math.cos(a)+'px')
      part.style.setProperty('--dy',r*Math.sin(a)+'px')
      part.onanimationend=()=>part.remove()
      layer.append(part)
    }
  }
  function pause(){
    paused=true
    stop()
    layer.classList.add('frozen')
  }
  function resume(){paused=false;layer.classList.remove('frozen')}
  function reset(){
    stop()
    resume()
    layer.replaceChildren()
  }
  return {play,impact,burst,pause,resume,reset}
}
