import {cues} from './audio/cues.js'

// All assets are bundled. Stream the 2-minute loop instead of decoding 45 MB of
// stereo PCM on a phone. Decode the short effects once for sample-accurate timing.
const readVolume=(key,initial)=>{
  const value=localStorage.getItem(key)
  return value!==null && /^\d{1,3}$/.test(value)?Math.min(100,Number(value)):initial
}
const sound=localStorage.getItem('sound')!=='off'
export const mixer={
  sound, music:(localStorage.getItem('music')??(sound?'on':'off'))==='on',
  muted:localStorage.getItem('muted')==='on',
  musicVolume:readVolume('musicVolume',38), soundVolume:readVolume('soundVolume',78)
}
const level=key=>mixer[key]&&!mixer.muted?mixer[key+'Volume']/100:0
export const audible=()=>!!(level('music')||level('sound'))
let ctx,track,bed,duck,fx,bank,decoding,activated=false,lastTap=-1
const playing=new Set()
const pending=new Set()
const masterMusic=.63
const masterEffects=.83

function ramp(node,value,seconds=.014){
  node.gain.setTargetAtTime(value,ctx.currentTime,seconds)
}
function loadBank(){
  if(!decoding)decoding=fetch(new URL('./audio/cues.wav',import.meta.url))
    .then(r=>{if(!r.ok)throw Error('audio');return r.arrayBuffer()})
    .then(bytes=>ctx.decodeAudioData(bytes))
    .then(buffer=>bank=buffer)
    .catch(()=>{decoding=null})
  return decoding
}
function startTrack(){
  if(!track){
    track=new Audio(new URL('./audio/pines.mp3',import.meta.url).href)
    track.loop=true
    ctx.createMediaElementSource(track).connect(bed)
  }
  if(track.paused)track.play().catch(()=>{}) // The next gesture can resume blocked playback.
}
function sync(){
  if(!ctx)return
  const visible=!document.hidden
  ramp(bed,visible?level('music')*masterMusic:0,.06)
  ramp(fx,visible?level('sound')*masterEffects:0)
  if(visible&&level('music'))startTrack()
  else track?.pause()
  if(visible&&level('sound'))loadBank()
  else stopSounds()
}
function unlock(){
  if(!audible()||document.hidden)return
  try{
    if(!ctx){
      const Context=window.AudioContext||window.webkitAudioContext
      if(!Context)return
      ctx=new Context({latencyHint:'interactive'})
      bed=ctx.createGain()
      duck=ctx.createGain()
      fx=ctx.createGain()
      bed.gain.value=0
      bed.connect(duck).connect(ctx.destination)
      fx.connect(ctx.destination)
    }
    if(ctx.state!=='running')ctx.resume().catch(()=>{})
    if(!activated){activated=true;sync()}
    else if(level('music')&&track?.paused)startTrack()
    if(level('sound')&&!decoding)loadBank()
  }catch{} // Unsupported audio must never prevent a move.
}
export function initSound(){
  for(const name of ['pointerdown','keydown','click']){
    document.addEventListener(name,e=>{
      if(!e.isTrusted||e.target.closest?.('#audio'))return
      unlock()
    },{capture:true,passive:true})
  }
  document.addEventListener('visibilitychange',()=>{
    if(!activated)return
    if(document.hidden)sync()
    else {unlock();sync()}
  })
  window.addEventListener('pagehide',()=>{stopSounds();track?.pause()})
  window.addEventListener('pageshow',()=>{if(activated)sync()})
}
export function setAudio(key,value){
  // Older versions had a single sound switch. Preserve its music default
  // before the first change to the now independent effects channel.
  if((key==='sound'||key==='soundVolume')&&localStorage.getItem('music')===null){
    localStorage.setItem('music',mixer.music?'on':'off')
  }
  mixer[key]=value
  localStorage.setItem(key,typeof value==='boolean'?(value?'on':'off'):String(value))
  // Raising a slider or switching a track on should always produce audible feedback.
  if(key!=='muted'&&value){
    const channel=key.replace('Volume','')
    if(!mixer[channel]){mixer[channel]=true;localStorage.setItem(channel,'on')}
    if(!mixer[channel+'Volume']){
      mixer[channel+'Volume']=channel==='music'?38:78
      localStorage.setItem(channel+'Volume',String(mixer[channel+'Volume']))
    }
    if(mixer.muted){mixer.muted=false;localStorage.setItem('muted','off')}
  }
  unlock()
  sync()
}
export function muteAll(){
  if(audible())setAudio('muted',true)
  else if((mixer.music&&mixer.musicVolume)||(mixer.sound&&mixer.soundVolume))setAudio('muted',false)
  else {setAudio('music',true);setAudio('sound',true)}
}

export function stopSounds(group){
  if(!ctx)return
  for(const token of pending)if(!group||token.group===group)token.cancelled=true
  for(const active of playing){
    if(group&&group!==active.group)continue
    ramp(active.gain,0,.005)
    active.source.stop(ctx.currentTime+.028)
  }
  if(!group||group==='scene'){
    duck.gain.cancelScheduledValues(ctx.currentTime)
    ramp(duck,1,.13)
  }
}

// The cue sheet is shared by live play and the offline preview video.
// Timing is relative to the confirmed move, the first frame of its animation.
export const accents={
  'horse-cannon':[['hoof',.19,.51],['boom',.64,.53]],
  cannons:[['boom',.26,.36],['boom',.65,.54]],
  rooks:[['blade',.16,.31],['blade',.56,.4]],
  stable:[['hoof',.23,.6],['swish',.43,.23]],
  corner:[['swish',.15,.24],['hoof',.4,.6]],
  fishing:[['hoof',.12,.46],['blade',.47,.42]],
  bolt:[['blade',.22,.37],['seal',.63,.5]],
  smother:[['seal',.27,.42],['boom',.64,.54]],
  face:[['swish',.19,.25],['blade',.5,.46]],
  double:[['blade',.32,.3],['boom',.32,.52]],
  mate:[['swish',.32,.31]]
}
export function sequence(key){
  if(accents[key])return [...accents[key],['mate',.79,.59],['seal',1.43,.46]]
  if(key==='take')return [['take',0,.93]]
  if(key==='offer')return [['offer',.035,.43]]
  if(key==='draw')return [['draw',.11,.55]]
  if(key==='stalemate')return [['stalemate',.15,.54]]
  if(key==='check')return [['check',.235,.32]]
  return [[key,0,.83]]
}

function schedule(group,notes,quiet=0){
  if(!activated||!level('sound')||document.hidden||!ctx)return
  const start=ctx.currentTime
  const token={group,cancelled:false}
  pending.add(token)
  const play=()=>{
    pending.delete(token)
    if(!bank||token.cancelled||!level('sound')||document.hidden||ctx.currentTime-start>.35)return
    const at=Math.max(start,ctx.currentTime)
    if(quiet){
      duck.gain.cancelScheduledValues(at)
      duck.gain.setTargetAtTime(.38,at,.039)
      duck.gain.setTargetAtTime(1,at+quiet,.26)
    }
    for(const [key,delay,volume] of notes){
      const [offset,duration]=cues[key]
      const source=ctx.createBufferSource(),gain=ctx.createGain()
      source.buffer=bank
      gain.gain.value=volume
      source.connect(gain).connect(fx)
      const item={source,gain,group}
      playing.add(item)
      source.onended=()=>{playing.delete(item);source.disconnect();gain.disconnect()}
      source.start(at+delay,offset,duration)
    }
  }
  if(bank)play()
  else loadBank().then(play)
}
export function moveSound(taken,animated=true,check=false){
  if(!taken)lastTap=(lastTap+1)%3
  const notes=taken?sequence('take'):[['tap'+lastTap,animated ? .133 : 0,.84]]
  if(check)notes.push(...sequence('check'))
  schedule('move',notes,taken ? .59 : 0)
}
export function sceneSound(key){
  stopSounds('scene')
  schedule('scene',sequence(key),accents[key]?2.15:key==='offer' ? .8 : 1.45)
}
export function audition(key){
  stopSounds('preview')
  schedule('preview',sequence(key==='tap'?'tap0':key),key==='mate'?2.15:key==='take' ? .59 : 0)
}
