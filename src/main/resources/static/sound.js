import {cues} from './audio/cues.js'
import {calls} from './audio/voice.js'

// All assets are bundled. Stream the 2-minute loop instead of decoding 45 MB of
// stereo PCM on a phone. Decode the short effects once for sample-accurate timing.
const readVolume=(key,initial)=>{
  const value=localStorage.getItem(key)
  return value!==null && /^\d{1,3}$/.test(value)?Math.min(100,Number(value)):initial
}
const sound=localStorage.getItem('sound')!=='off'
const defaults={music:38,sound:78,voice:88}
const channels=Object.keys(defaults)
export const mixer={
  sound, music:(localStorage.getItem('music')??(sound?'on':'off'))==='on',
  voice:(localStorage.getItem('voice')??(sound?'on':'off'))==='on',
  muted:localStorage.getItem('muted')==='on',
  ...Object.fromEntries(channels.map(c=>[c+'Volume',readVolume(c+'Volume',defaults[c])]))
}
const level=key=>mixer[key]&&!mixer.muted?mixer[key+'Volume']/100:0
export const audible=()=>channels.some(level)
let ctx,track,bed,duck,activated=false,lastTap=-1
const playing=new Set()
const pending=new Set()
export const master={music:.63,sound:.83,voice:.96}
const banks={
  sound:{url:'./audio/cues.wav',clips:cues},
  voice:{url:'./audio/voice.wav',clips:calls}
}

function ramp(node,value,seconds=.014){
  node.gain.setTargetAtTime(value,ctx.currentTime,seconds)
}
function loadBank(bank){
  if(!bank.decoding)bank.decoding=fetch(new URL(bank.url,import.meta.url))
    .then(r=>{if(!r.ok)throw Error('audio');return r.arrayBuffer()})
    .then(bytes=>ctx.decodeAudioData(bytes))
    .then(buffer=>bank.buffer=buffer)
    .catch(()=>{bank.decoding=null})
  return bank.decoding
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
  ramp(bed,visible?level('music')*master.music:0,.06)
  if(visible&&level('music'))startTrack()
  else track?.pause()
  for(const [name,bank] of Object.entries(banks)){
    const value=visible?level(name)*master[name]:0
    ramp(bank.output,value)
    if(value)loadBank(bank)
    else stopSounds(null,name)
  }
  if(!visible||(!level('sound')&&!level('voice')))stopSounds()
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
      bed.gain.value=0
      bed.connect(duck).connect(ctx.destination)
      for(const bank of Object.values(banks)){
        bank.output=ctx.createGain()
        bank.output.gain.value=0
        bank.output.connect(ctx.destination)
      }
    }
    if(ctx.state!=='running')ctx.resume().catch(()=>{})
    if(!activated){activated=true;sync()}
    else if(level('music')&&track?.paused)startTrack()
    for(const [name,bank] of Object.entries(banks))if(level(name)&&!bank.decoding)loadBank(bank)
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
  // Freeze the inherited defaults before changing an older sound preference.
  if(key==='sound'||key==='soundVolume'){
    for(const c of ['music','voice'])if(localStorage.getItem(c)===null)localStorage.setItem(c,mixer[c]?'on':'off')
  }
  mixer[key]=value
  localStorage.setItem(key,typeof value==='boolean'?(value?'on':'off'):String(value))
  // Raising a slider or switching a track on should always produce audible feedback.
  if(key!=='muted'&&value){
    const channel=key.replace('Volume','')
    if(!mixer[channel]){mixer[channel]=true;localStorage.setItem(channel,'on')}
    if(!mixer[channel+'Volume']){
      mixer[channel+'Volume']=defaults[channel]
      localStorage.setItem(channel+'Volume',String(mixer[channel+'Volume']))
    }
    if(mixer.muted){mixer.muted=false;localStorage.setItem('muted','off')}
  }
  unlock()
  sync()
}
export function muteAll(){
  if(audible())setAudio('muted',true)
  else if(channels.some(c=>mixer[c]&&mixer[c+'Volume']))setAudio('muted',false)
  else for(const c of channels)setAudio(c,true)
}

export function stopSounds(group,channel){
  if(!ctx)return
  const matches=item=>(!group||item.group===group)&&(!channel||item.channel===channel)
  for(const token of pending)if(matches(token))token.cancelled=true
  for(const active of playing){
    if(!matches(active)||active.stopping)continue
    active.stopping=true
    ramp(active.gain,0,.005)
    active.source.stop(ctx.currentTime+.028)
  }
  if(!channel&&(!group||group==='scene')){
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

// A finishing capture has two distinct beats. "吃" finishes before "绝杀…"
// starts, even with motion disabled. The offline video uses these timings too.
export function speech(key){
  if(!calls[key])return []
  return [[key,key==='take' ? .205 : .93,.94]]
}
function announce(group,key){
  const notes=speech(key)
  if(!notes.length)return
  schedule(group,notes,notes[0][1]+calls[key][1]-.08,'voice')
}
function schedule(group,notes,quiet=0,channel='sound'){
  if(!activated||!level(channel)||document.hidden||!ctx)return
  const bank=banks[channel]
  const start=ctx.currentTime
  const token={group,channel,cancelled:false}
  pending.add(token)
  const play=()=>{
    pending.delete(token)
    if(!bank.buffer||token.cancelled||!level(channel)||document.hidden||ctx.currentTime-start>.35)return
    const at=Math.max(start,ctx.currentTime)
    let shift=0
    if(channel==='voice'&&group!=='preview'){
      // A fast recapture may arrive before the first word even starts. Space
      // the calls on the audio clock without delaying the game or its clock.
      stopSounds('preview','voice')
      for(const active of playing){
        if(active.channel==='voice'&&active.group==='move'&&!active.stopping){
          shift=Math.max(shift,active.end+.025-start-notes[0][1])
        }
      }
      // When rapidly scrubbing a record, drop stale calls instead of queuing
      // a long procession of announcements after the board has stopped.
      if(shift>1.4){stopSounds('move','voice');shift=0}
    }
    if(quiet){
      duck.gain.cancelScheduledValues(at)
      duck.gain.setTargetAtTime(.38,at,.039)
      duck.gain.setTargetAtTime(1,at+quiet+shift,.26)
    }
    for(const [key,delay,volume] of notes){
      const [offset,duration]=bank.clips[key]
      const source=ctx.createBufferSource(),gain=ctx.createGain()
      source.buffer=bank.buffer
      gain.gain.value=volume
      source.connect(gain).connect(bank.output)
      const when=Math.max(start+delay+shift,at)
      const item={source,gain,group,channel,end:when+duration}
      playing.add(item)
      source.onended=()=>{playing.delete(item);source.disconnect();gain.disconnect()}
      source.start(when,offset,duration)
    }
  }
  if(bank.buffer)play()
  else loadBank(bank).then(play)
}
export function moveSound(taken,animated=true,check=false){
  if(!taken)lastTap=(lastTap+1)%3
  const notes=taken?sequence('take'):[['tap'+lastTap,animated ? .133 : 0,.84]]
  if(check)notes.push(...sequence('check'))
  schedule('move',notes,taken ? .59 : 0)
  if(taken)announce('move','take')
}
export function sceneSound(key){
  stopSounds('scene')
  schedule('scene',sequence(key),accents[key]?2.15:key==='offer' ? .8 : 1.45)
  announce('scene',key)
}
export function audition(key){
  stopSounds('preview')
  schedule('preview',sequence(key==='tap'?'tap0':key),key==='mate'?2.15:key==='take' ? .59 : 0)
  announce('preview',key)
}
