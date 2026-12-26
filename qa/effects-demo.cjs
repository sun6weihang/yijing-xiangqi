// Record the actual board and animation timelines with a caption strip, in isolation.
// Requires Playwright, FFMPEG_PATH and: node qa/isolated.mjs effects-demo.cjs
const {browser,page,out,errors,assert}=require('./browser.cjs')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {join}=require('node:path')
if(process.env.YIJING_ISOLATED!=='true')throw Error('Use an isolated test server')
const fps=30
const file=join(out,'effects.mp4')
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
    const lessons=await api('mates')
    const start=async(fen='')=>api('games',{mode:'LOCAL',rules:'CASUAL',fen})
    const move=(g,code)=>api('games/'+g.game.id,{type:'MOVE',move:code,seq:g.nextSeq})
    const local=await move(await move(await start(),'c3c4'),'c6c5')
    const taken=await move(local,'c4c5')
    const drawn=await api('games/'+taken.game.id,{type:'DRAW'})
    const generic=await move(await start('4k4/3R5/4P4/9/9/3C5/9/9/9/5K3 w'),'e7e8')
    const shots=[
      {type:'take',title:'吃子',tip:'兵七进一，吃掉过河前的黑卒。',game:taken.game,ms:1200},
      {type:'offer',title:'求和',tip:'收到求和请求后，可以同意，也可以继续下棋。',game:taken.game,ms:1600},
      {type:'draw',title:'和棋',tip:'双方同意和棋，赛后报告记录和棋原因。',game:drawn.game,ms:2350},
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
      document.querySelector('.strip strong').textContent=i<4?'对局特效':'经典杀法'
      document.querySelector('.strip small').textContent=String(i+1).padStart(2,'0')+' / '+shots.length
      document.querySelector('.note b').textContent=shot.title
      document.querySelector('.note p').textContent=shot.tip
      const opts={flipped:false,gameId:String(i),readonly:true}
      board.draw({...opts,fen:previous,animate:false})
      window.launch=()=>{
        if(isMove)board.draw({...opts,fen:g.fen,check:!!g.result,last:g.steps.at(-1).move,ply:1,side:-1})
        if(shot.type==='offer')offerScene({seat:-1,drawOffer:1})
        else if(g.result)endScene(g,false)
        const all=document.querySelector('.board-frame').getAnimations({subtree:true})
        all.forEach(a=>a.pause())
        window.seek=ms=>{
          all.forEach(a=>a.currentTime=ms)
          if(shot.type==='take'&&ms>750)document.querySelector('.take-fx')?.remove()
        }
      }
    }
    return shots.map(({title,ms})=>({title,ms}))
  })
}
;(async()=>{
  const b=await browser()
  let ff
  try{
    const p=await page(b,960,1200,{reducedMotion:'no-preference'})
    const shots=await setup(p)
    const time=new Date('2026-01-01T00:00:00Z')
    await p.clock.install({time})
    await p.clock.pauseAt(new Date(time.getTime()+5000))
    const snap=()=>p.screenshot({type:'jpeg',quality:96,timeout:12000})
    ff=spawn(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-f','image2pipe','-vcodec','mjpeg','-i','pipe:0',
      '-an','-c:v','libx264','-crf','17','-preset','fast','-threads','4','-pix_fmt','yuv420p','-movflags','+faststart',file],
      {windowsHide:true,stdio:['pipe','ignore','inherit']})
    const result=once(ff,'exit')
    let frames=0
    async function emit(buf,n=1){while(n--){if(!ff.stdin.write(buf))await once(ff.stdin,'drain');frames++}}
    for(const [i,shot] of shots.entries()){
      await p.evaluate(i=>window.begin(i),i)
      await p.evaluate(()=>document.fonts.ready)
      await emit(await snap(),i===0?25:i===1||i===2?7:16)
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
    console.log('PASS',frames,'frames',frames/fps,'seconds',file)
  }finally{
    if(ff&&ff.exitCode===null)ff.kill()
    await b.close()
  }
})().catch(e=>{console.error(e);process.exitCode=1})
