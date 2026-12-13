(() => {
  const KEY='rabbit-demo-audio-v1'
  const params=new URLSearchParams(location.hash.slice(1))
  let saved={}
  try { saved=JSON.parse(localStorage.getItem(KEY)) || {} } catch {}
  const clamp=(value,fallback)=>{
    if (value===null || value===undefined || value==='') return fallback
    const number=Number(value)
    return Number.isFinite(number)?Math.min(1,Math.max(0,number)):fallback
  }
  const levels={
    music:clamp(params.get('music') ?? saved.music,.32),
    effects:clamp(params.get('effects') ?? saved.effects,.62),
    mute:params.has('mute') ? params.get('mute')==='1' : saved.mute===true
  }
  let audio,channels,settings,muteControl
  let current=[null,null]
  let openingScene
  let effectTimer
  const cache=new Map()
  const layers=[{name:null,run:0},{name:null,run:0}]
  let speaking
  function adjust() {
    if (channels) {
      const duck=speaking && !speaking.paused && !speaking.muted
      channels[0].gain.setTargetAtTime(levels.mute?0:levels.music*(duck?.30:1),audio.currentTime,.16)
      channels[1].gain.setTargetAtTime(levels.mute?0:levels.effects*(duck?.50:1),audio.currentTime,.12)
    }
    try { localStorage.setItem(KEY,JSON.stringify(levels)) } catch {}
  }
  function buffer(name) {
    if (!cache.has(name)) {
      const binary=window.rabbitSoundStems?.[name]
      if (!binary) return Promise.reject(new Error('Unknown sound'))
      const bytes=Uint8Array.from(atob(binary),symbol=>symbol.charCodeAt(0))
      cache.set(name,audio.decodeAudioData(bytes.buffer))
    }
    return cache.get(name)
  }
  function setLayer(index,name) {
    const layer=layers[index]
    if (!audio || layer.name===name) return
    layer.name=name
    const identity=++layer.run
    if (layer.source) {
      layer.gain.gain.setTargetAtTime(0,audio.currentTime,.12)
      layer.source.stop(audio.currentTime+.58)
      layer.source=undefined
    }
    if (!name) return
    buffer(name).then(decoded=>{
      if (layer.run!==identity) return
      const source=audio.createBufferSource()
      const gain=audio.createGain()
      source.buffer=decoded
      source.loop=true
      gain.gain.value=0
      source.connect(gain).connect(channels[index])
      gain.gain.setTargetAtTime(1,audio.currentTime,.24)
      source.start()
      layer.source=source
      layer.gain=gain
    }).catch(()=>{})
  }
  function unlock() {
    const Context=window.AudioContext || window.webkitAudioContext
    if (!Context || !window.rabbitSoundStems) return
    if (!audio) {
      audio=new Context()
      channels=[audio.createGain(),audio.createGain()]
      for (const gain of channels) {gain.gain.value=0;gain.connect(audio.destination)}
    }
    if (audio.state==='suspended') audio.resume().catch(()=>{})
    adjust()
    current.forEach((name,index)=>setLayer(index,name))
  }
  function scene(music,ambience) {
    current=[music||null,ambience||null]
    current.forEach((name,index)=>setLayer(index,name))
  }
  function pause() {
    if (audio && audio.state==='running') audio.suspend().catch(()=>{})
  }
  function effect(name,level=1) {
    if (!audio || levels.mute) return
    buffer(name).then(decoded=>{
      const source=audio.createBufferSource()
      const gain=audio.createGain()
      source.buffer=decoded
      gain.gain.value=level
      source.connect(gain).connect(channels[1])
      source.start()
    }).catch(()=>{})
  }
  function mix(next) {
    Object.assign(levels,next)
    for (const item of settings?.querySelectorAll('input[type=range]') || []) {
      item.value=String(Math.round(levels[item.name]*100))
      item.setAttribute('aria-valuetext',item.value+' percent')
    }
    adjust()
  }
  function carry(query) {
    query.set('music',String(levels.music))
    query.set('effects',String(levels.effects))
    query.set('mute',levels.mute?'1':'0')
    return query
  }
  function opening(id,step) {
    const key=id+'-'+step
    if (key===openingScene) return
    openingScene=key
    clearTimeout(effectTimer)
    if (['01.01','01.02','01.03'].includes(id)) {
      scene('warm','locker')
      if (id==='01.02' && step===0) effect('notification')
    } else if (id==='01.04') {
      if (step<2) scene('warm','stadium')
      else if (step===2) {
        scene(null,'stadium_muffled')
        effect('stadium_gasp')
        effectTimer=setTimeout(()=>scene(null,null),950)
      } else scene(null,'stadium_hush')
    } else if (id==='01.05') {
      scene(null,'hospital')
      if (step===5) effect('notification')
    } else if (id==='01.06') {
      scene('sidelined','bedroom')
      if (step===0) effect('notification')
    } else scene(null,null)
  }
  function install() {
    muteControl=document.getElementById('mute')
    if (!muteControl) return
    if (levels.mute && !muteControl.checked) { muteControl.checked=true;muteControl.dispatchEvent(new Event('change')) }
    muteControl.addEventListener('change',()=>mix({mute:muteControl.checked}))
    const label=muteControl.closest('label')
    if (label?.lastChild?.nodeType===Node.TEXT_NODE) label.lastChild.textContent=' Mute all audio'
    settings=document.createElement('details')
    settings.className='demo-sound'
    const summary=document.createElement('summary')
    summary.textContent='Sound settings'
    settings.append(summary)
    for (const [key,name] of [['music','Music'],['effects','Sound effects']]) {
      const label=document.createElement('label')
      label.textContent=name+' '
      const range=document.createElement('input')
      Object.assign(range,{type:'range',name:key,min:0,max:100,value:Math.round(levels[key]*100)})
      range.setAttribute('aria-valuetext',range.value+' percent')
      range.addEventListener('input',()=>mix({[key]:Number(range.value)/100}))
      label.append(range)
      settings.append(label)
    }
    document.querySelector('main')?.append(settings)
  }
  document.addEventListener('DOMContentLoaded',install)
  document.addEventListener('click',event=>{
    if (event.isTrusted) unlock()
    const link=event.target.closest?.('a[href]')
    if (!link) return
    const href=link.getAttribute('href')
    if (!href?.includes('.html#') || href.endsWith('#new')) return
    const [file,currentHash]=href.split('#')
    link.href=file+'#'+carry(new URLSearchParams(currentHash))
  },true)
  for (const event of ['play','pause','ended','emptied','volumechange']) {
    document.addEventListener(event,({target})=>{
      if (!['AUDIO','VIDEO'].includes(target.tagName)) return
      if (event==='play' && !target.muted) speaking=target
      if (['pause','ended','emptied'].includes(event) && speaking===target) speaking=null
      adjust()
    },true)
  }
  window.addEventListener('pagehide',pause)
  window.addEventListener('pageshow',()=>{if (audio) unlock()})
  window.DemoAudio={unlock,scene,pause,effect,mix,carry,opening,levels}
})()
