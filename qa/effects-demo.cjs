// Record the actual board and animation timelines with a caption strip, in isolation.
// Requires Playwright, FFMPEG_PATH and: node qa/isolated.mjs effects-demo.cjs
const {browser,page,out,errors,assert}=require('./browser.cjs')
const {spawn,spawnSync}=require('node:child_process')
const {writeFileSync}=require('node:fs')
const {once}=require('node:events')
const {join}=require('node:path')
if(process.env.YIJING_ISOLATED!=='true')throw Error('Use an isolated test server')
const fps=30
const file=join(out,'effects.mp4')
const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg'
// The video frames use a paused browser clock. Mix the exact offsets from the
// game's cue sheet on the same timeline so recording speed cannot change sync.
function mixSound(timeline,{cues,calls,levels},frames){
  const sampleRate=44100,n=Math.round(frames*sampleRate/fps)
  const pcm=(name,channels)=>{
    const r=spawnSync(ffmpeg,['-v','error','-i',join(__dirname,'../src/main/resources/static/audio',name),
      '-t',String(n/sampleRate),'-ac',String(channels),'-ar',String(sampleRate),'-f','f32le','pipe:1'],
      {windowsHide:true,maxBuffer:96*1024*1024})
    assert.equal(r.status,0,r.stderr?.toString())
    return new Float32Array(r.stdout.buffer,r.stdout.byteOffset,r.stdout.length/4)
  }
  const bg=pcm('pines.mp3',2),fx=pcm('cues.wav',1),voice=pcm('voice.wav',1)
  const duck=new Float32Array(n).fill(1),mo=new Float32Array(n)
  for(const {at,notes,words,quiet} of timeline){
    const start=Math.round(at*sampleRate)
    if(quiet)duck.fill(.38,start,Math.round((at+quiet)*sampleRate))
    for(const [events,bank,clips,gain] of [[notes,fx,cues,levels.sound],[words,voice,calls,levels.voice]]){
      for(const [key,delay,level] of events){
        const [offset,len]=clips[key]
        const from=Math.round(offset*sampleRate),to=start+Math.round(delay*sampleRate)
        const size=Math.min(n-to,Math.round(len*sampleRate))
        assert.ok(from+size<=bank.length)
        for(let j=0;j<size;j++)mo[to+j]+=bank[from+j]*level*gain
      }
    }
  }
  let dim=1,peak=0
  const mix=new Float32Array(n*2)
  for(let i=0;i<n;i++){
    dim+=(duck[i]-dim)/(sampleRate*(duck[i]<dim ? .039 : .26))
    const fade=Math.min(1,i/(sampleRate*.14),(n-i)/(sampleRate*.54))
    for(let k=0;k<2;k++){
      const value=(mo[i]+bg[2*i+k]*levels.music*dim)*fade
      mix[2*i+k]=value
      peak=Math.max(peak,Math.abs(value))
    }
  }
  assert.ok(peak>.25&&peak<.98,'bad demo peak '+peak)
  console.log('Mixed speech + cues + music, peak',peak.toFixed(3))
  const raw=join(out,'mix.f32')
  writeFileSync(raw,Buffer.from(mix.buffer))
  const r=spawnSync(ffmpeg,['-v','error','-y','-i',join(out,'visuals.mp4'),'-f','f32le','-ar',String(sampleRate),'-ac','2','-i',raw,
    '-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',file],{windowsHide:true})
  assert.equal(r.status,0,r.stderr?.toString())
}
async function setup(p) {
  await p.addStyleTag({content:`
    body{width:960px;height:1200px;overflow:hidden;display:flex;flex-direction:column;align-items:center}
    body:before{background-size:cover}
    .strip{display:flex;align-items:center;width:820px;height:117px;gap:24px}
    .strip .brand span{font-size:61px}.strip .brand i{font-size:21px;width:27px;height:30px}
    .strip strong{font-weight:500;font-size:26px;color:#446557;letter-spacing:.16em;border-left:1px solid #7c8e80;padding-left:26px}
    .strip small{margin-left:auto;font:italic 31px Georgia;color:#49695d;letter-spacing:.07em}
    .reel{width:820px}
    .note{width:850px;text-align:center;padding-top:44px;display:grid;gap:10px}
    .note b{font:normal 50px/1.2 var(--brush);color:#7d3025;letter-spacing:.08em}
    .note p{font-size:27px;letter-spacing:.025em;color:#254d42}
  `})
  return p.evaluate(async()=>{
    const {api}=await import('./common.js')
    const {Chessboard}=await import('./board.js')
    const {offerScene,endScene,clearScene}=await import('./effects.js')
    const {matePattern}=await import('./tactics.js')
    const {sequence,accents,speech,master,mixer}=await import('./sound.js')
    const levels=Object.fromEntries(Object.entries(master).map(([k,v])=>[k,v*mixer[k+'Volume']/100]))
    const {cues}=await import('./audio/cues.js')
    const {calls}=await import('./audio/voice.js')
    const lessons=await api('mates')
    const checks=await api('checks')
    const start=async(fen='')=>api('games',{mode:'LOCAL',rules:'CASUAL',fen})
    const move=(g,code)=>api('games/'+g.game.id,{type:'MOVE',move:code,seq:g.nextSeq})
    const first=await move(await start(),'c3c4')
    const local=await move(first,'c6c5')
    const taken=await move(local,'c4c5')
    const drawn=await api('games/'+taken.game.id,{type:'DRAW'})
    const generic=await move(await start('4k4/3R5/4P4/9/9/3C5/9/9/9/5K3 w'),'d4e4')
    const captureMate=await move(await start('4k4/9/4N4/9/9/C1p1p4/9/9/9/3K5 w'),'a4e4')
    if(matePattern(generic.game).key!=='mate'||matePattern(captureMate.game).key!=='horse-cannon')throw Error('Wrong example')
    lessons[0]=captureMate.game
    const shots=[
      {type:'tap0',title:'落子',tip:'《松间对弈》起，红方走兵七进一。',game:first.game,ms:880},
      {type:'tap1',title:'落子',tip:'黑方应以卒３进１，木棋轻叩棋盘。',game:local.game,ms:780},
      {type:'take',title:'吃子',tip:'兵七进一，吃掉过河前的黑卒。',game:taken.game,ms:1200},
      {type:'offer',title:'求和',tip:'收到求和请求后，可以同意，也可以继续下棋。',game:taken.game,ms:1600},
      {type:'draw',title:'和棋',tip:'双方同意和棋，赛后报告记录和棋原因。',game:drawn.game,ms:2350},
      ...checks.map(({name,tip,game})=>({type:'check',title:name,tip,game,ms:1770})),
      {type:'mate',title:'绝杀',tip:'对方正被将军，已无合法应着。',game:generic.game,ms:2870},
      ...lessons.map(game=>{const m=matePattern(game);return {type:m.key,title:m.title,tip:m.tip,game,ms:2870}})
    ]
    document.body.innerHTML='<div class="strip"><div class="brand"><span>弈境</span><i>棋</i></div><strong></strong><small></small></div>'+
      '<div class="reel"><div class="board-frame"><div class="board" id="board"></div><div class="fx-stage" id="effects"></div></div></div>'+
      '<div class="note"><b></b><p></p></div>'
    const board=new Chessboard(document.querySelector('#board'),()=>{})
    window.begin=i=>{
      clearScene();board.stopMotion()
      const shot=shots[i],g=shot.game
      const isMove=!['draw','offer'].includes(shot.type)
      const previous=isMove?(g.steps.at(-2)?.fen||g.initialFen):g.fen
      document.querySelector('.strip strong').textContent=shot.type==='check'?'将军演示':
        accents[shot.type]&&shot.type!=='mate'?'经典杀法':'对局特效'
      document.querySelector('.strip small').textContent=String(i+1).padStart(2,'0')+' / '+shots.length
      document.querySelector('.note b').textContent=shot.title
      document.querySelector('.note p').textContent=shot.tip
      const opts={flipped:false,gameId:String(i),readonly:true}
      board.draw({...opts,fen:previous,animate:false})
      window.launch=()=>{
        const step=g.steps.at(-1)
        if(isMove)board.draw({...opts,fen:g.fen,check:step.check,terminal:!!g.result,last:step.move,ply:1,side:-step.side})
        if(shot.type==='offer')offerScene({seat:-1,drawOffer:1})
        else if(g.result)endScene(g,false)
        const all=document.querySelector('.board-frame').getAnimations({subtree:true})
        all.forEach(a=>a.pause())
        window.seek=ms=>{
          all.forEach(a=>a.currentTime=ms)
          if(ms>790)document.querySelector('.take-fx')?.remove()
        }
      }
    }
    let nextTap=2
    return {cues,calls,levels,shots:shots.map(({title,ms,type,game})=>{
      const mate=!!accents[type]
      const notes=type.startsWith('tap')?[[type,.133,.84]]:sequence(type)
      const words=speech(type)
      if(mate||type==='check'){
        if(game.steps.at(-1).captured){
          notes.unshift(...sequence('take'))
          words.unshift(...speech('take'))
        }else notes.push(['tap'+nextTap++%3,.133,.84])
      }
      const quiet=words.length?Math.max(...words.map(([k,d])=>d+calls[k][1]-.08)):({offer:.8,draw:1.45}[type]||0)
      return {title,ms,notes,words,quiet}
    })}
  })
}
;(async()=>{
  const b=await browser()
  let ff
  try{
    const p=await page(b,960,1200,{reducedMotion:'no-preference'})
    const {shots,...audio}=await setup(p)
    const timeline=[]
    const time=new Date('2026-01-01T00:00:00Z')
    await p.clock.install({time})
    await p.clock.pauseAt(new Date(time.getTime()+5000))
    const snap=()=>p.screenshot({type:'jpeg',quality:96,timeout:12000})
    ff=spawn(ffmpeg,['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-f','image2pipe','-vcodec','mjpeg','-i','pipe:0',
      '-an','-c:v','libx264','-crf','17','-preset','fast','-threads','4','-pix_fmt','yuv420p','-movflags','+faststart',join(out,'visuals.mp4')],
      {windowsHide:true,stdio:['pipe','ignore','inherit']})
    const result=once(ff,'exit')
    let frames=0
    async function emit(buf,n=1){while(n--){if(!ff.stdin.write(buf))await once(ff.stdin,'drain');frames++}}
    for(const [i,shot] of shots.entries()){
      await p.evaluate(i=>window.begin(i),i)
      await p.evaluate(()=>document.fonts.ready)
      await emit(await snap(),i===0?32:i<=4?7:16)
      timeline.push({...shot,at:frames/fps})
      await p.evaluate(()=>window.launch())
      for(let k=0;k<Math.ceil(shot.ms*fps/1000);k++){
        await p.evaluate(t=>window.seek(t),k*1000/fps)
        await emit(await snap())
      }
      console.log('Captured',shot.title,frames)
    }
    ff.stdin.end()
    const [status]=await result
    assert.equal(status,0)
    assert.deepEqual(errors,[])
    mixSound(timeline,audio,frames)
    writeFileSync(join(out,'effects-timeline.json'),JSON.stringify(timeline,null,2))
    console.log('PASS',frames,'frames',frames/fps,'seconds',file)
  }finally{
    if(ff&&ff.exitCode===null)ff.kill()
    await b.close()
  }
})().catch(e=>{console.error(e);process.exitCode=1})
