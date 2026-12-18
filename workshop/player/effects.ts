type Sound='grab'|'drop'|'hit'|'win'

export function buildEffects(mute:HTMLButtonElement,layer:HTMLElement){
  let audio:AudioContext|undefined
  let tone:OscillatorNode|undefined
  let enabled=false
  function stop(){
    tone?.stop()
    tone=undefined
  }
  function play(event:Sound){
    if(!enabled||!audio||audio.state==='closed') return
    stop()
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
    stop()
    layer.classList.add('frozen')
  }
  function resume(){layer.classList.remove('frozen')}
  function reset(){
    stop()
    resume()
    layer.replaceChildren()
  }
  return {play,burst,pause,resume,reset}
}
