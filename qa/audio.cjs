// Verify real Web Audio playback on a private game server, without a microphone.
const {browser,page,host,out,errors,assert}=require('./browser.cjs')
const {join}=require('node:path')
if(process.env.YIJING_ISOLATED!=='true')throw Error('Use node qa/isolated.mjs audio.cjs')
async function loadClips(pg){
  await pg.evaluate(async()=>{
    probe.cues=(await import('./audio/cues.js')).cues
    probe.calls=(await import('./audio/voice.js')).calls
    const last=Object.values(probe.calls).at(-1)
    probe.voiceEnd=last[0]+last[1]
  })
}
async function attach(pg){
  // Observe native source timestamps and measure PCM at all three gain outputs.
  await pg.addInitScript(()=>{
    window.probe={sounds:[],words:[],media:[],meters:[],peaks:[0,0,0]}
    const original=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(at,offset,duration){
      const voice=Math.abs(this.buffer.duration-probe.voiceEnd)<.03
      const index=voice?probe.calls:probe.cues
      const clip=Object.keys(index).find(k=>Math.abs(index[k][0]-offset)<.0001)
      const list=voice?probe.words:probe.sounds
      const record={clip,at,delay:at-this.context.currentTime,duration,text:index[clip]?.[2]}
      if(voice)this.spoken=record
      list.push(record)
      return original.apply(this,arguments)
    }
    const stop=AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop=function(at){
      if(this.spoken)this.spoken.stop=at
      return stop.apply(this,arguments)
    }
    const getMedia=AudioContext.prototype.createMediaElementSource
    AudioContext.prototype.createMediaElementSource=function(audio){
      probe.media.push(audio)
      return getMedia.apply(this,arguments)
    }
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dest){
      if(this instanceof GainNode&&dest===this.context.destination){
        const meter=this.context.createAnalyser()
        meter.fftSize=4096
        const buffer=new Float32Array(meter.fftSize)
        connect.call(this,meter)
        const k=probe.meters.push({node:this,meter})-1
        setInterval(()=>{
          meter.getFloatTimeDomainData(buffer)
          for(const f of buffer)probe.peaks[k]=Math.max(probe.peaks[k],Math.abs(f))
        },16)
      }
      return connect.apply(this,arguments)
    }
  })
  await pg.goto(host,{waitUntil:'networkidle'})
  await loadClips(pg)
}
;(async()=>{
  const b=await browser()
  let p
  try{
    p=await page(b,1366,825,{reducedMotion:'no-preference'})
    p.setDefaultTimeout(8500)
    await attach(p)
    const click=sel=>p.locator(sel).first().click()
    const act=name=>click('[data-do="'+name+'"]')
    const pref=name=>click('[data-pref="'+name+'"]')
    const move=async code=>{await click('[data-square="'+code.slice(0,2)+'"]');await click('[data-square="'+code.slice(2)+'"]')}
    const visible=sel=>p.locator(sel).first().waitFor()
    const events=()=>p.evaluate(()=>probe.sounds.map(e=>e.clip))
    const words=()=>p.evaluate(()=>probe.words.map(e=>e.text))
    const reset=()=>p.evaluate(()=>{probe.sounds=[];probe.words=[];probe.peaks=[0,0,0]})
    const change=async(id,n)=>p.locator('#'+id).evaluate((el,n)=>{
      el.value=n
      el.dispatchEvent(new Event('input',{bubbles:true}))
    },n)
    assert.equal(await p.evaluate(()=>probe.media.length),0)
    await click('#settings')
    await p.waitForFunction(()=>probe.peaks[0]>.0005&&probe.media[0].currentTime>.12)
    assert.ok(await p.evaluate(()=>probe.media.length===1&&probe.media[0].loop&&Math.abs(probe.media[0].duration-120)<.2))
    await p.screenshot({path:join(out,'audio-settings.png')})
    for(const [width,height] of [[320,667],[390,844],[768,1024],[1280,720]]){
      await p.setViewportSize({width,height})
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
        document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1))
      if(width===390)await p.screenshot({path:join(out,'audio-phone.png')})
    }
    await p.evaluate(()=>{probe.media[0].currentTime=119.78})
    await p.waitForFunction(()=>probe.media[0].currentTime<1.5&&!probe.media[0].paused)
    await p.waitForFunction(()=>probe.media[0].currentTime>.25)
    // Headless windows stay visible. Exercise the page's visibility listener
    // while keeping the browser's real audio context and media element.
    await p.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'))
    })
    assert.ok(await p.evaluate(()=>probe.media[0].paused))
    await p.evaluate(()=>{
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await p.waitForFunction(()=>!probe.media[0].paused)
    await pref('sound')
    await p.reload({waitUntil:'networkidle'})
    await loadClips(p)
    await click('#settings')
    assert.equal(await p.locator('[data-pref=sound]').isChecked(),false)
    assert.equal(await p.locator('[data-pref=music]').isChecked(),true)
    assert.equal(await p.locator('[data-pref=voice]').isChecked(),true)
    await p.waitForFunction(()=>probe.peaks[0]>.0005)
    await pref('sound')
    await p.waitForFunction(()=>probe.sounds.length===1)
    await reset()
    console.log('PASS visibility pause and resume, music stays enabled after effects-only change and reload')
    await act('try-tap')
    await p.waitForFunction(()=>probe.peaks[1]>.01)
    assert.deepEqual(await events(),['tap0'])
    await act('try-take')
    await p.waitForFunction(()=>probe.meters[0].node.gain.value<.55)
    await p.waitForFunction(()=>probe.peaks[2]>.05)
    const peaks=await p.evaluate(()=>probe.peaks)
    await p.waitForFunction(()=>probe.meters[0].node.gain.value>.95)
    await act('try-mate')
    assert.deepEqual(await events(),['tap0','take','swish','mate','seal'])
    assert.deepEqual(await words(),['吃','绝杀'])
    await change('voiceVolume',64)
    await pref('voice')
    await reset()
    await act('try-take')
    assert.deepEqual(await events(),['take'])
    assert.deepEqual(await words(),[])
    await pref('voice')
    await change('musicVolume',25)
    await change('soundVolume',69)
    await pref('music')
    assert.ok(await p.evaluate(()=>probe.media[0].paused))
    await pref('sound')
    assert.ok(await p.locator('[data-do=try-tap]').isDisabled())
    assert.ok(await p.locator('[data-do=try-take]').isEnabled())
    await p.waitForTimeout(300)
    await reset()
    await act('try-take')
    await p.waitForFunction(()=>probe.peaks[2]>.05)
    assert.deepEqual(await events(),[])
    assert.deepEqual(await words(),['吃'])
    assert.ok(await p.evaluate(()=>probe.peaks[0]<.001&&probe.peaks[1]<.001))
    await pref('music')
    await pref('sound')
    await act('close')
    await click('#audio')
    assert.equal(await p.evaluate(()=>probe.media[0].paused),true)
    await click('#settings')
    await visible('#muted-hint')
    await act('unmute')
    await p.waitForFunction(()=>!probe.media[0].paused)
    await act('close')
    console.log('PASS music, effects and speech PCM, loop, duck and restore, mute, voice-only and effects-only preview. Peak levels',peaks)
    await p.reload({waitUntil:'networkidle'})
    await loadClips(p)
    await click('#settings')
    assert.equal(await p.locator('#musicVolume').inputValue(),'25')
    assert.equal(await p.locator('#soundVolume').inputValue(),'69')
    assert.equal(await p.locator('#voiceVolume').inputValue(),'64')
    await act('close')
    await click('[data-choice=LOCAL]');await click('[data-choice=CASUAL]')
    await act('start');await visible('.match')
    await click('[data-square=c3]');await click('[data-square=c3]')
    assert.deepEqual(await events(),[])
    await move('c3c4');await visible('[data-step="1"]')
    await move('c6c5');await visible('[data-step="2"]')
    await move('c4c5');await visible('.take-title')
    assert.match(await p.locator('.take-title').textContent(),/吃卒红/)
    await p.evaluate(()=>document.querySelector('#board').getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=402}))
    await p.screenshot({path:join(out,'audio-capture.png')})
    await click('[data-square=e6]')
    assert.equal(await p.locator('.take-title').count(),0)
    await p.waitForTimeout(1100)
    assert.deepEqual(await events(),['tap0','tap1','take'])
    assert.deepEqual(await words(),['吃'])
    assert.ok(await p.evaluate(()=>Math.abs(probe.sounds[0].delay-.133)<.03))
    await act('prev');await act('next')
    await p.waitForFunction(()=>probe.sounds.length===4)
    assert.deepEqual(await events(),['tap0','tap1','take','take'])
    assert.deepEqual(await words(),['吃','吃'])
    await act('draw');await act('confirm');await visible('.fx-scene.peace')
    assert.deepEqual((await events()).slice(-2),['offer','draw'])
    await visible('dialog[open] .outcome')
    await act('replay-ending');await visible('.fx-scene.peace')
    assert.deepEqual((await events()).slice(-2),['draw','draw'])
    assert.deepEqual(await words(),['吃','吃'])
    await act('report');await act('close');await act('new')
    console.log('PASS valid moves only, impact timing, capture callout, single-step replay, local offer, draw and end replay')
    await reset()
    await click('[href="#study"]');await act('mates');await act('mates-0')
    await visible('#demo-effects .fx-scene')
    assert.deepEqual(await events(),['tap2','hoof','boom','mate','seal'])
    assert.deepEqual(await words(),['绝杀马后炮'])
    await p.waitForFunction(()=>probe.peaks[2]>.05)
    await click('dialog .primary');await visible('#demo-effects [data-effect=cannons]')
    assert.deepEqual((await events()).slice(-5),['tap0','boom','boom','mate','seal'])
    assert.deepEqual(await words(),['绝杀马后炮','绝杀重炮'])
    for(const [key,first,second] of [
      ['rooks','blade','blade'],['stable','hoof','swish'],['corner','swish','hoof'],
      ['fishing','hoof','blade'],['bolt','blade','seal'],['smother','seal','boom'],
      ['face','swish','blade'],['double','blade','boom']
    ]){
      await reset()
      await click('dialog .primary')
      await visible('#demo-effects [data-effect="'+key+'"]')
      const [landing,...clips]=await events()
      assert.match(landing,/^tap[0-2]$/)
      assert.deepEqual(clips,[first,second,'mate','seal'],key)
      assert.deepEqual(await words(),['绝杀'+await p.locator('#modalTitle').textContent()])
      const delta=await p.evaluate(()=>probe.sounds[2].delay-probe.sounds[1].delay)
      assert.ok(key==='double'?Math.abs(delta)<.03:delta>.12,key+' accent timing')
    }
    console.log('PASS all 10 classic endings with matching audio sequences and simultaneous double check')
    await act('close')
    await click('[href="#hall"]');await click('#settings');await pref('motion');await act('close')
    await reset()
    await act('fen')
    await p.locator('[name=fen]').fill('4k4/9/4N4/9/9/C1p1p4/9/9/9/3K5 w')
    await click('#fenForm button');await visible('[data-do=reset-fen]');await act('start')
    await visible('.match');await move('a4e4')
    await visible('dialog[open] .outcome')
    assert.equal(await p.locator('.fx-scene,.take-title,.take-fx').count(),0)
    assert.deepEqual(await events(),['take','hoof','boom','mate','seal'])
    assert.deepEqual(await words(),['吃','绝杀马后炮'])
    assert.ok(await p.evaluate(()=>probe.words[0].at+probe.words[0].duration<probe.words[1].at))
    await p.waitForTimeout(1150)
    await reset()
    await p.waitForFunction(()=>probe.peaks[2]>.05)
    await act('close');await act('new')
    await click('#settings');await pref('motion');await pref('sound');await act('close')
    await reset()
    await act('start');await visible('.match');await move('a4e4');await visible('[data-effect=horse-cannon]')
    assert.equal(await p.locator('.take-title').count(),0)
    assert.deepEqual(await events(),[])
    assert.deepEqual(await words(),['吃','绝杀马后炮'])
    assert.equal(await p.locator('[data-effect=check]').count(),0)
    console.log('PASS capture followed by named mate without overlap, with motion or effects off')
    await act('report');await act('close');await act('new')
    await click('#settings');await pref('sound');await act('close')
    await act('fen');await p.locator('[name=fen]').fill('4k4/3R2R2/9/9/9/9/9/9/9/5K3 w')
    await click('#fenForm button');await p.locator('dialog').waitFor({state:'hidden'})
    await act('start');await visible('.match');await reset()
    await move('d8d7');await visible('[data-effect=stalemate]')
    assert.match((await events()).join(','),/^tap[0-2],stalemate$/)
    assert.deepEqual(await words(),[])
    await act('report');await act('close');await act('new')
    await act('fen');await p.locator('[name=fen]').fill('4k4/3R5/4P4/9/9/3C5/9/9/9/5K3 w')
    await click('#fenForm button');await p.locator('dialog').waitFor({state:'hidden'})
    await act('start');await visible('.match');await reset()
    await move('d4e4');await visible('[data-effect=mate]')
    assert.deepEqual(await words(),['绝杀'])
    await p.waitForFunction(()=>probe.peaks[2]>.05)
    await act('report');await reset();await act('replay-ending');await visible('[data-effect=mate]')
    assert.deepEqual(await words(),['绝杀'])
    console.log('PASS generic mate and replay say only 绝杀, no words for draw or stalemate')
    await act('report');await act('close');await act('new')
    await act('fen');await p.locator('[name=fen]').fill('4k4/9/3R5/9/9/9/9/9/9/5K3 w')
    await click('#fenForm button');await p.locator('dialog').waitFor({state:'hidden'})
    await act('start');await visible('.match');await reset()
    await move('d7e7');await visible('.checked')
    await visible('[data-effect=check]')
    assert.deepEqual(await words(),[])
    assert.match((await events()).join(','),/^tap[0-2],check$/)
    await click('#audio');await p.waitForTimeout(250);await reset()
    await p.waitForTimeout(350)
    assert.ok((await p.evaluate(()=>probe.peaks)).every(v=>v<.0002))
    assert.equal(await p.evaluate(()=>probe.media.length),1)
    console.log('PASS stalemate, check, capture-mate, animation independent of audio, silence after mute, no duplicate player')
    await click('#audio');await act('resign');await act('confirm');await visible('dialog[open] .outcome')
    await act('close');await act('new')
    await click('[data-choice=AI]')
    await act('fen')
    await p.locator('[name=fen]').fill('3nkn3/3Ra4/9/9/9/9/9/9/9/3K5 w')
    await click('#fenForm button');await p.locator('dialog').waitFor({state:'hidden'})
    await act('start');await visible('.match');await reset()
    await move('d8e8');await visible('[data-step="2"]')
    assert.deepEqual(await words(),['吃','吃'])
    const calls=await p.evaluate(()=>probe.words)
    assert.ok(calls[0].at+calls[0].duration<=calls[1].at)
    assert.ok(calls.every(c=>c.stop==null))
    await p.waitForFunction(()=>probe.meters[2].node.context.currentTime>probe.words[1].at+.24)
    assert.ok(await p.evaluate(()=>probe.peaks[2]>.05))
    assert.deepEqual(errors,[])
    console.log('PASS quick AI recapture keeps both 吃 calls in order without truncation or overlap')
  }catch(e){
    if(p){
      console.log(await p.evaluate(()=>({events:window.probe?.sounds,words:window.probe?.words,peaks:window.probe?.peaks,
        media:window.probe?.media.map(a=>[a.readyState,a.paused,a.currentTime,a.duration,a.error?.message])})))
      await p.screenshot({path:join(out,'audio-failed.png')})
    }
    throw e
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
