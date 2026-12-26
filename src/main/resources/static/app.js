import {Chessboard} from './board.js'
import {START,color,unpack,motionAllowed} from './position.js'
import {initSound,muteAll,audible,setAudio,sceneSound,stopSounds,audition} from './sound.js'
import {clearScene,offerScene,endScene} from './effects.js'
import {$,$$,esc,icon,btn,ib,modal,close,toast,token,remember,forget,api,notationText,download,sideName,group} from './common.js'
import {state as s,chess,at,shownFen,resetSelection,onTurn,active,watching} from './state.js'
import {renderSetup,renderRoom} from './setup.js'
import {renderMatch,updateClock,reportBody} from './match.js'
import {puzzles,openings} from './content.js'
import {join,disconnect,transmit} from './net.js'
import {library,libraryAction,openLogin,openProfile,settings,refreshMixer,handleForm} from './pages.js'

const board=new Chessboard($('#board'),square=>guard(()=>choose(square)))
const nav=[['hall','hall','对弈大厅'],['study','book','棋局研习'],['history','history','对局记录'],['ranking','trophy','排行榜']]
let polling=false,shownResult='',lost=false,confirmAction=null,reportTimer,waitingForReview=false
function header(){
  $('#nav').innerHTML=nav.map(([key,ico,title])=>'<a href="#'+key+'" class="'+(s.page===key?'active':'')+'" '+(s.page===key?'aria-current="page"':'')+'>'+icon(ico,18)+title+'</a>').join('')
  $('#audio').innerHTML=icon(audible()?'sound':'mute',20)
  $('#audio').ariaLabel=$('#audio').title=audible()?'关闭全部声音':'开启声音'
  $('#settings').innerHTML=icon('gear',20)
  $('#profile').innerHTML='<span class="avatar"></span><strong>'+esc(s.user?.kind==='USER'?s.user.name:'访客棋手')+'</strong>'+icon('down',15)
  $('#profile').ariaLabel='个人中心'
}
function display(){
  const g=chess(),i=at(),current=g?.steps[i-1]
  board.draw({fen:shownFen(),gameId:g?.id||'',ply:i,terminal:!!g?.result&&i===g.steps.length,flipped:s.flipped,selected:s.selected,legal:s.showHints?(s.view?.legal||s.preview?.legal||[]):[],
    last:current?.move||'',check:current?.check??(i===0&&s.view?.game.steps.length===0?s.view.check:s.preview?.check),
    side:i!==0?-current.side:shownFen().split(' ')[1]==='b'?-1:1,readonly:s.view?!onTurn():!!s.room,animate:s.motion,hint:s.hint})
  const banner=$('#banner')
  const msg=lost?'连接暂时中断，正在重连…':''
  banner.textContent=msg;banner.hidden=!msg
}
function render(){
  header()
  $('#hall').hidden=s.page!=='hall';$('#library').hidden=s.page==='hall'
  if(s.page!=='hall')return
  display()
  const old=$('#steps'), previous=old?.scrollTop
  $('#panel').innerHTML=s.view?renderMatch():s.room?renderRoom(s.room,s.user):renderSetup(s.opts,s.user)
  const list=$('#steps')
  if(list){
    if(previous)list.scrollTop=previous
    const marked=list.querySelector('.current')
    if(marked){
      const y=marked.getBoundingClientRect().top-list.getBoundingClientRect().top
      if(y<0 || y+marked.offsetHeight>list.clientHeight)list.scrollTop+=y-list.clientHeight/2+marked.offsetHeight/2
    }
  }
  updateClock()
}
async function navigate(){
  const page=location.hash.slice(1)
  s.page=nav.some(([id])=>id===page)?page:'hall'
  if(s.page!=='hall'){stopScene();board.stopMotion()}
  render()
  if(s.page!=='hall')await library(s.page)
  else if(chess()?.result && !s.history && shownResult!==chess().id)showResult()
}
function hall(){
  if(s.page!=='hall'){s.page='hall';history.replaceState(null,'','#hall')}
  render()
  window.scrollTo({top:0,behavior:'instant'})
}
function notifyError(e){
  if($('#dialog').open){
    let warning=$('#modal .form-error')
    if(!warning){warning=document.createElement('p');warning.className='form-error';$('.modal-body').append(warning)}
    warning.textContent=e.message
  }else toast(e.message||'操作失败',e.code==='WRONG_SERVICE'||e.code==='OFFLINE'?9000:2600)
}
async function guard(fn){try{await fn()}catch(e){notifyError(e)}}
function stopScene(silence=true){
  clearTimeout(reportTimer)
  waitingForReview=false
  if(silence)stopSounds('scene')
  clearScene()
}
function openReport(automatic=false){
  stopScene(!automatic)
  modal('赛后报告',reportBody(chess()),'report-modal')
}
function showResult(animate=false,replay=false){
  const g=chess()
  if(!g?.result || (s.history&&!replay) || s.page!=='hall')return
  shownResult=g.id
  stopScene()
  if(s.cursor!=null)return
  if($('#dialog').open){
    // A remote mate can arrive while the player is reading a settings dialog.
    // Announce it once without closing or replacing the current dialog.
    if(animate&&!document.hidden)endScene(g,s.flipped,$('#effects'),false)
    return
  }
  const delay=animate&&!document.hidden?endScene(g,s.flipped,$('#effects'),s.motion):0
  if(!delay&&!g.report.pending)return openReport(true)
  waitingForReview=!delay
  reportTimer=setTimeout(()=>{
    waitingForReview=false
    if(chess()?.id===g.id && s.page==='hall' && s.cursor==null && !$('#dialog').open)openReport(true)
  },delay||2750)
}
function replayEnding(){
  const g=chess()
  if(!g?.result)return
  // Repaint the two saved positions without sending a command or resubmitting the game.
  if(g.steps.length && g.result.reason!=='AGREED')jump(g.steps.length-1)
  jump(g.steps.length)
  showResult(true,true)
}
function applyView(next,initial=false){
  const prev=s.view
  if(prev && !initial && next.game.id!==prev.game.id)return
  if(prev && !initial && next.revision<prev.revision)return
  const changed=!prev||initial||next.revision!==prev.revision
  s.timeReceived=performance.now()
  s.view=next
  if(!changed)return
  if(!prev || initial || prev.game.steps.length!==next.game.steps.length) {
    resetSelection()
    if(s.cursor!==null && s.cursor>=next.game.steps.length)s.cursor=null
  }
  render()
  if(prev?.drawOffer!==next.drawOffer){
    clearScene()
    if(prev?.drawOffer)stopSounds('scene')
    if(!initial && next.drawOffer && !next.game.result && s.page==='hall' && s.cursor==null &&
        !document.hidden)offerScene(next,s.motion)
  }
  if(next.game.result && !s.history){
    if(shownResult!==next.game.id)showResult(!initial)
    else if(waitingForReview&&!next.game.report.pending&&!$('#dialog').open)openReport(true)
    else if($('#dialog').open && $('#dialog').classList.contains('report-modal')){
      // Reviews can finish during the animation or after the report was closed.
      // Only update a visible report. Never replay a scene or reopen a dismissed dialog.
      $('#modal .modal-body').innerHTML=reportBody(next.game)
    }
  }
}
async function poll(){
  const g=chess()
  if(!g||s.history||s.room||s.busy||polling||(g.result&&!g.report.pending))return
  polling=true
  try{
    const v=await api('games/'+g.id,undefined,3200)
    if(chess()?.id===g.id&&!s.history){if(lost){lost=false;display()}applyView(v)}
  }catch(e){
    if(chess()?.id!==g.id)return
    if(e.status===404||e.status===401){
      reset();hall();toast('此对局已不在运行，已结束的棋局可在对局记录查看')
    }else{lost=true;display()}
  }finally{polling=false}
}
function reset(){
  stopScene();board.stopMotion();disconnect()
  sessionStorage.removeItem('room');sessionStorage.removeItem('match')
  Object.assign(s,{view:null,history:false,room:null,flipped:s.opts.side===-1 && s.opts.mode!=='LOCAL',cursor:null,opening:null,puzzle:null})
  resetSelection();lost=false;shownResult=''
}
async function start(custom=null){
  if(s.busy)return
  if(s.opts.mode==='ONLINE'&&!custom)return openRoom('CREATE')
  const opt=custom||{...s.opts}
  if(opt.side===0)opt.side=Math.random()<.5?1:-1
  if(opt.mode==='LOCAL')opt.side=1
  s.busy=true
  try{
    const v=await api('games',opt)
    reset();s.previous={...opt};s.flipped=opt.side===-1
    if(opt.mode==='PUZZLE')s.puzzle=puzzles.find(x=>x.fen===opt.fen)
    sessionStorage.setItem('match',v.game.id)
    applyView(v,true);hall();close()
  }finally{s.busy=false}
}
async function send(type,move){
  if(!s.view||s.busy||s.history)return
  const cmd={type,seq:s.view.nextSeq,move}
  if(s.room){transmit(type,cmd);return}
  s.busy=true
  try{const id=chess().id;const next=await api('games/'+id,cmd);if(chess()?.id===id)applyView(next)}
  finally{s.busy=false}
}
async function getPreview(){
  const fen=s.opts.fen||START
  if(!s.preview||s.preview.fen!==fen)s.preview=await api('rules',{fen})
  return s.preview
}
async function choose(square){
  if(s.busy)return
  if(s.history||s.cursor!==null)return toast('正在回看棋谱，此处不能落子')
  if(watching())return toast('观战席只能查看棋局')
  if(!s.view&&(s.room||s.opts.mode==='ONLINE'))return toast('请在联机房间内准备开局')
  if(s.view&&!active()) return toast('本局已经结束，可以复盘或再来一局')
  if(s.view&&!onTurn())return toast(s.view.thinking?'电脑正在思考':'还没轮到你走棋')
  if(!s.view && s.opts.mode==='AI' && s.opts.side===-1)return toast('点「开始对弈」，电脑将执红先行')
  const v=s.view||await getPreview()
  if(!s.view && s.opts.mode==='AI'&&v.side!==1)return toast('请先点击「开始对弈」')
  const map=unpack(shownFen())
  const pos=(9-Number(square[1]))*9+square.charCodeAt(0)-97
  const code=s.selected+square
  if(s.selected===square){resetSelection();display();return}
  if(s.selected && v.legal.includes(code)){
    $('#notice').hidden=true
    if(!s.view)await start({...s.opts,side:1})
    await send('MOVE',code);return
  }
  if(color(map[pos])===v.side){
    $('#notice').hidden=true
    s.selected=square;s.hint=''
    if(!v.legal.some(m=>m.startsWith(square)))toast('这枚棋子当前没有合法落点')
    display();return
  }
  toast(s.selected?'该位置不能落子，请选择标记的交叉点':'请先选择'+sideName(v.side)+'的棋子')
}
function confirm(title,detail,label,fn,decoration='') {
  confirmAction=fn
  modal(title,decoration+'<p>'+esc(detail)+'</p><div class="actions duo">'+btn('close','取消')+btn('confirm',label,'','danger')+'</div>')
}
function entry(fn){
  if(s.room && (active()&&!watching()||!s.view&&!watching()))return toast('请先结束联机对局或离开房间')
  if(active()&&!watching()){
    confirm('结束当前对局','当前对局将按认输结算并存入对局记录。','认输并继续',async()=>{await send('RESIGN');close();reset();await fn()})
  }else {reset();return fn()}
}
function openRoom(type,room=''){
  if(s.user?.kind!=='USER')return openLogin('login','请使用独立账号加入联机对局。登录后即可创建或加入房间。')
  close()
  join({type,room,side:s.opts.side,seconds:s.opts.seconds,rules:s.opts.rules},roomEvent)
}
function roomEvent(event,data){
  if(event==='state'){
    const first=!s.view||s.view.game.id!==data.view?.game.id
    lost=false;s.room=data;s.opts.mode='ONLINE'
    if(data.view){
      if(first){s.flipped=data.view.seat===-1;s.cursor=null}
      applyView(data.view,first)
    }
    render()
  }else if(event==='leave'){
    reset();hall()
    if(data==='CLOSED')toast('房主已关闭房间')
    if(data==='REPLACED')toast('你已在另一个窗口加入此房间')
  }else if(event==='offline'){lost=true;display()}
  else if(event==='error')toast(data)
}
function jump(i){
  if(!s.view)return
  stopScene();close();$('#notice').hidden=true
  const n=chess().steps.length
  s.cursor=i>=n?null:Math.max(0,i)
  resetSelection();render()
}
async function action(key){
  switch(key){
    case 'start':return start()
    case 'unmute':muteAll();refreshMixer();header();return
    case 'try-tap':case 'try-take':case 'try-mate':return audition(key.slice(4))
    case 'close':return close()
    case 'confirm':{const fn=confirmAction;confirmAction=null;close();return fn?.()}
    case 'new':return entry(()=>hall())
    case 'restart':return entry(()=>start(s.previous))
    case 'undo':return send('UNDO')
    case 'resign':return confirm('确认认输','认输后立即结算，仍可回看棋谱和评审报告。','确认认输',()=>send('RESIGN'))
    case 'draw':{
      const g=chess(),accept=!!s.view.drawOffer
      if(g.rules==='XQ2020' && Number(g.fen.split(' ')[5])<=25)
        return toast('竞赛规则前 25 回合不能提和。练习模式可随时协议和棋。',3500)
      if(!accept && g.mode==='ONLINE' && g.rules==='XQ2020' && s.view.side!==s.view.seat)
        return toast('请在己方行棋时提和')
      const propose=g.mode==='ONLINE'&&!accept
      // A local game has no pending-offer state. Its two players share this dialog.
      if(g.mode==='LOCAL')sceneSound('offer')
      const local=g.mode==='LOCAL'&&s.motion&&motionAllowed()
      const mark=local?'<div class="fx-agree" aria-hidden="true"><i class="chip red">帅</i><b>求和</b><i class="chip">將</i></div>':''
      return confirm(propose?'向对方提和':'确认和棋',propose?'对方同意后本局以和棋结束。':accept?'同意对方的提和请求后，本局立即结束。':'请确认双方均同意和棋。',propose?'发送提和':'同意和棋',()=>send('DRAW'),mark)
    }
    case 'decline':return send('DECLINE')
    case 'flip':stopScene();s.flipped=!s.flipped;display();return
    case 'first':return jump(0)
    case 'prev':return jump(at()-1)
    case 'next':return jump(at()+1)
    case 'last':case 'live':return jump(chess().steps.length)
    case 'hint':{
      if(!onTurn())return toast('请等到己方回合')
      const fen=shownFen(),r=await api('engine',{fen,level:'HARD',budgetMs:450})
      if(shownFen()===fen){s.hint=r.move;display();toast(s.puzzle?.tip||'蓝圈标明建议着法')}
      return
    }
    case 'report':return openReport()
    case 'replay-ending':return replayEnding()
    case 'export':stopScene();return modal('导出棋谱','<p class="muted">中文棋谱方便阅读，JSON 文件保留逐手局面和评审数据。</p>'+btn('export-txt','中文棋谱 · TXT','download','primary wide')+btn('export-json','完整记录 · JSON','download','secondary wide'))
    case 'export-json':case 'export-txt':{
      const g=chess(),asText=key==='export-txt'
      download('弈境-'+g.id.slice(0,8)+(asText?'.txt':'.json'),asText?'\uFEFF'+notationText(g):JSON.stringify(g,null,2),asText?'text/plain;charset=utf-8':'application/json')
      close();return
    }
    case 'copy-room':case 'copy-fen':{
      const value=key==='copy-room'?s.room.code:shownFen()
      try{await navigator.clipboard.writeText(value);toast('已复制')}catch{modal('复制内容','<textarea readonly>'+esc(value)+'</textarea>')}
      return
    }
    case 'create-room':return openRoom('CREATE')
    case 'ready':return transmit('READY')
    case 'leave':if(!transmit('LEAVE')){reset();hall()}return
    case 'join-box':case 'watch-box':{
      const watch=key==='watch-box'
      if(s.user?.kind!=='USER')return openLogin('login','登录后即可加入房间。')
      const suggested=sessionStorage.getItem('inviteRoom')||''
      return modal(watch?'输入房号观战':'加入房间','<form id="roomForm" data-watch="'+watch+'"><label>6 位房间号<input required name="room" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" value="'+(/^\d{6}$/.test(suggested)?suggested:'')+'" placeholder="请输入房间号" autofocus></label><button class="primary wide">'+(watch?'开始观战':'加入房间')+'</button></form>')
    }
    case 'fen':return modal('导入局面','<form id="fenForm"><label>中国象棋 FEN<textarea rows="4" name="fen" required maxlength="180">'+esc(s.opts.fen||START)+'</textarea></label><p class="muted">大写代表红方，小写代表黑方。w 为红先，b 为黑先。将帅须在九宫内。</p><button class="primary wide">验证并载入</button></form>')
    case 'reset-fen':s.opts.fen='';s.preview=null;resetSelection();return render()
    case 'how':return modal('对弈说明','<p>选择模式、执子和每方用时，点击「开始对弈」。在标准棋盘上直接走出第一手也可以开局。</p><p>先点击己方棋子，再点击绿色圆点或带虚线圈的对手棋子。再次点击已选棋子可取消选择。</p><p>竞赛模式前 25 回合不能协议和棋。重复走法可触发变着提醒，单方长将判负。练习模式可提前提和，普通局面第三次出现即判和。</p><p>点击棋谱可只读回看，再点「回到当前棋局」。回看期间棋钟继续计时。人机可悔棋，联机断线限时 60 秒。</p><p>只要本机 Java 服务在运行，人机和本地模式都无需互联网。局后会自动保存和上报。</p>')
    case 'daily':return entry(()=>start({mode:'PUZZLE',side:1,level:'HARD',seconds:300,fen:puzzles[0].fen}))
    case 'practice':{const fen=shownFen(),side=fen.split(' ')[1]==='b'?-1:1;return entry(()=>start({mode:'AI',side,level:'NORMAL',seconds:600,fen}))}
    case 'to-library':location.hash='study';return
    case 'to-history':location.hash='history';return
    default:return libraryAction(key,callbacks)
  }
}
function loadRecord(g,opening=null){
  s.history=true;s.opening=opening;s.cursor=null
  const remaining=side=>g.result?.reason==='TIMEOUT' && g.result.winner===-side ? 0 :
    Math.max(0,g.initialMs-g.steps.filter(x=>x.side===side).reduce((n,p)=>n+p.elapsedMs,0))
  s.view={game:g,side:g.fen.split(' ')[1]==='b'?-1:1,seat:0,check:g.steps.at(-1)?.check,
    clock:{red:remaining(1),black:remaining(-1)}}
  hall()
}
async function afterLogin(){
  await navigate()
  if(s.user?.kind==='USER'&&s.page==='hall'&&!s.view&&!s.room&&s.opts.mode==='ONLINE'){
    const code=sessionStorage.getItem('inviteRoom')
    if(code&&/^\d{6}$/.test(code))await action('join-box')
  }
}
const callbacks={render,entry,hall,start,loadRecord,reset,confirm,refresh:afterLogin}
initSound()
$('#audio').onclick=()=>{muteAll();header()}
$('#settings').onclick=settings
$('#profile').onclick=()=>guard(openProfile)
$('#dialog').addEventListener('click',e=>{if(e.target===$('#dialog'))close()})
$('#dialog').addEventListener('close',()=>{
  stopSounds('preview')
  if($('#dialog').classList.contains('lesson-modal')){stopSounds('scene');stopSounds('move')}
  if($('#dialog .fx-agree')&&!chess()?.result)stopSounds('scene')
})
document.addEventListener('click',e=>guard(async()=>{
  const el=e.target.closest('button')
  if(!el||el.disabled)return
  const {key,choice,step,do:op}=el.dataset
  if(key){
    s.opts[key]=key==='side'?Number(choice):choice
    if(key==='mode'&&choice==='ONLINE')s.opts.fen=''
    s.flipped=s.opts.side===-1 && s.opts.mode!=='LOCAL'
    resetSelection();render();return
  }
  if(step!=null)return jump(Number(step))
  if(op)return action(op)
}))
document.addEventListener('input',e=>{
  if(!e.target.dataset.volume)return
  setAudio(e.target.dataset.volume,Number(e.target.value))
  refreshMixer();header()
})
document.addEventListener('change',e=>{
  if(e.target.id==='time')s.opts.seconds=Number(e.target.value)
  if(e.target.dataset.pref){
    const name=e.target.dataset.pref
    if(name==='music'||name==='sound'||name==='voice'){
      setAudio(name,e.target.checked)
      refreshMixer();header()
      if(name==='sound'&&e.target.checked)audition('tap')
      if(name==='voice'&&e.target.checked)audition('take')
      return
    }
    localStorage.setItem(name,e.target.checked?'on':'off')
    s[name==='hints'?'showHints':name]=e.target.checked
    if(name==='motion'&&!s.motion)stopScene()
    display();header()
  }
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target,fields=Object.fromEntries(new FormData(form))
  guard(async()=>{
    if(form.id==='fenForm'){
      const result=await api('rules',fields)
      if(result.result)throw Error('此局面已经结束，请载入可继续对弈的 FEN')
      s.opts.fen=result.fen;s.preview=result;close();resetSelection();render();toast('局面已载入，'+sideName(result.side)+'先行')
    }else if(form.id==='roomForm'){
      sessionStorage.removeItem('inviteRoom')
      openRoom(form.dataset.watch==='true'?'WATCH':'JOIN',fields.room)
    }
    else await handleForm(form,fields,callbacks)
  })
})
window.addEventListener('hashchange',()=>guard(navigate))
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',e=>{
  if(e.matches){stopScene();board.stopMotion()}
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('#dialog').open){stopScene();resetSelection();display()}
  if(!s.view||s.page!=='hall'||$('#dialog').open||e.target.closest('button,textarea,input,select'))return
  if(e.key==='ArrowLeft')jump(at()-1)
  if(e.key==='ArrowRight')jump(at()+1)
})
async function init(){
  const invited=location.hash==='#online'
  if(invited){s.opts.mode='ONLINE';history.replaceState(null,'','#hall')}
  header();render()
  try{
    if(token()){
      try{s.user=await api('me');sessionStorage.setItem('session',token())}
      catch(e){if(e.status===401)forget();else throw e}
    }
    if(!s.user){const login=await api('guest',{});s.user=login.player;remember(login)}
    const room=sessionStorage.getItem('room'),id=sessionStorage.getItem('match')
    if(room&&s.user.kind==='USER')join(JSON.parse(room),roomEvent)
    else if(id){
      try{
        const view=await api('games/'+id)
        const g=view.game
        s.flipped=view.seat===-1
        s.previous={mode:g.mode,rules:g.rules,level:g.level,seconds:g.initialMs/1000,fen:g.initialFen,side:view.seat}
        if(g.mode==='PUZZLE')s.puzzle=puzzles.find(x=>x.fen===g.initialFen)
        applyView(view,true)
      }catch(e){if(e.status===404||e.status===403)sessionStorage.removeItem('match');else throw e}
    }
    if(invited&&!room&&!id){
      await afterLogin()
      if(s.user.kind!=='USER'&&!$('#dialog').open){
        const code=sessionStorage.getItem('inviteRoom')
        const invite=code&&/^\d{6}$/.test(code)?'登录后即可加入房间 '+code+'。':'登录后，点「加入房间」并输入房主的六位房号。'
        openLogin('login',invite+'第一次来可以先注册。')
      }
    }else await navigate()
  }catch(e){notifyError(e);if(e.code==='OFFLINE')setTimeout(init,3000)}
}
setInterval(()=>{if(s.view?.thinking||chess()?.report?.pending)poll()},200)
setInterval(poll,1800)
setInterval(updateClock,180)
init()
