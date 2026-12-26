import {START} from './board.js'
import {$,$$,esc,icon,btn,ib,modal,close,toast,remember,forget,api,modes,reasons,fmtDay,outcome} from './common.js'
import {state as s,active} from './state.js'
import {puzzles,openings} from './content.js'

const toggle=(key,title,checked,sub)=>'<label class="switch"><span><b>'+title+'</b><small>'+sub+'</small></span><input type="checkbox" data-pref="'+key+'" '+(checked?'checked':'')+'></label>'
export function settings(){
  modal('偏好设置',toggle('sound','落子音效',s.sound,'走子或吃子时播放轻响')+toggle('motion','走棋动画',s.motion,'保留棋子移动轨迹')+toggle('hints','合法落点',s.showHints,'选子后显示可走及可吃的位置')+btn('how','对弈说明','help','link'))
}
export function openLogin(mode='login',note=''){
  const reg=mode==='register'
  modal(reg?'创建棋手账号':'棋手登录',(note?'<p class="muted">'+esc(note)+'</p>':'')+
    '<form id="account" data-mode="'+mode+'"><label>棋手昵称<input name="name" required autofocus minlength="2" maxlength="16" autocomplete="username" placeholder="2 至 16 位汉字、字母、数字或下划线"></label>'+
    '<label>密码<input type="password" required name="password" minlength="6" maxlength="128" autocomplete="'+(reg?'new-password':'current-password')+'" placeholder="至少 6 位"></label>'+
    '<button type="submit" class="primary wide">'+(reg?'注册并登录':'登录')+'</button></form>'+
    (reg?btn('login','已有账号，去登录','','link'):btn('register','还没有账号，立即注册','','link'))+
    '<p class="muted">账号及记录保存在当前棋局服务器。游客历史归属于原游客身份。</p>')
}
export async function openProfile(){
  if(!s.user)return
  const stat=await api('sync'),guest=s.user.kind==='GUEST'
  modal('个人中心','<div class="profile-line"><div class="avatar">'+icon('user',23)+'</div><div><b>'+esc(s.user.name)+'</b><p class="muted">'+(guest?'访客棋手':'已登录')+'</p></div></div>'+
    '<div class="sync-stat"><b>'+icon('cloud')+(stat.local?'内置验收平台':'外部开放平台')+'</b><p>已上报 '+stat.sent+'　待补传 '+stat.queued+'　被拒绝 '+stat.rejected+'</p>'+
    btn(stat.paused?'resume-sync':'pause-sync',stat.paused?'恢复自动上报':'暂停单机上报',stat.paused?'play':'stop','link')+'</div>'+
    (guest?'<div class="actions duo">'+btn('register','注册棋手','user')+btn('login','登录','logout','primary')+'</div>':btn('logout','退出登录','logout','secondary wide')))
}
export async function handleForm(form,fields,cb){
  if(form.id!=='account')return
  const submit=form.querySelector('[type=submit]')
  submit.disabled=true
  try{
    const login=await api(form.dataset.mode,fields)
    cb.reset();remember(login);s.user=login.player;close();await cb.refresh()
    toast('欢迎，'+login.player.name)
  }finally{submit.disabled=false}
}
function title(h,sub,actions=''){
  return '<div class="section-head"><div><h1>'+h+'</h1><p>'+sub+'</p></div><div class="actions">'+actions+'</div></div>'
}
function empty(msg){return '<div class="empty">'+icon('book',36)+'<p>'+msg+'</p>'+btn('hall','前往对弈大厅','arrow','primary')+'</div>'}
function study(which){
  const chosen=which==='openings'?openings:puzzles
  return title('棋局研习','从经典开局走到残局，逐步拆解攻守。')+
    '<div class="subnav">'+btn('puzzles','残局挑战','puzzle',which==='puzzles'?'primary':'secondary')+btn('openings','开局研习','book',which==='openings'?'primary':'secondary')+'</div>'+
    '<div class="shelf">'+chosen.map((item,i)=>'<button class="lesson paper" data-do="'+which+'-'+i+'"><div class="lesson-img"><span>'+String(i+1).padStart(2,'0')+'</span></div><div class="lesson-main"><small>'+item.kind+'</small><h2>'+item.name+'</h2><p>'+item.tip+'</p><b>'+(which==='openings'?'查看棋谱':'开始挑战')+icon('arrow',16)+'</b></div></button>').join('')+'</div>'
}
function historyList(rows){
  const states={QUEUED:'待补传',SENT:'已上报',REJECTED:'未通过'}
  return title('对局记录','最近 100 局 · 选择一局可逐手回放和导出棋谱。',btn('profile','同步状态','cloud')+ib('refresh','刷新记录','redo'))+
    (rows.length?'<div class="paper records">'+rows.map(r=>'<button class="history-row" data-do="record-'+r.id+'"><span class="result-mark '+(r.result.winner===1?'red':'')+'">'+(r.result.winner===1?'红':r.result.winner===-1?'黑':'和')+'</span><span class="record-main"><b>'+esc(r.red.name)+' <em>对</em> '+esc(r.black.name)+'</b><small>'+modes[r.mode]+' · '+fmtDay(r.endedAt)+' · '+r.count+' 手</small></span><span class="record-meta"><b>'+outcome(r.result)+'</b><small>'+reasons[r.result.reason]+'</small></span><span class="synced '+r.state+'">'+states[r.state]+'</span>'+icon('next')+'</button>').join('')+'</div>':empty('暂无记录，结束一局后会自动保存。'))
}
function ranking(table){
  const row=(p,mine=false)=>'<div class="rank-row '+(mine?'mine':'')+'"><strong>'+ (p.rank||'—')+'</strong><b>'+esc(p.name)+(mine?'（我）':'')+'</b><span>'+p.wins+'</span><span>'+p.losses+'</span><span>'+p.draws+'</span><strong>'+p.points+'</strong></div>'
  return title('排行榜','胜 3 分，和 1 分，负 0 分。展示前 50 名和我的排名。',btn('refresh','刷新榜单','redo'))+
    '<div class="paper rank"><div class="rank-row caption"><span>排名</span><span>棋手</span><span>胜</span><span>负</span><span>和</span><span>积分</span></div>'+row(table.mine,true)+table.top.map(p=>row(p)).join('')+'</div>'+
    (!table.top.length?empty('首局上报后即可上榜。'):'')
}
let ticket=0
export async function library(page){
  const order=++ticket,el=$('#library')
  el.innerHTML='<div class="empty">读取中…</div>'
  try{
    const html=page==='study'?study('puzzles'):page==='ranking'?ranking(await api('rankings')):historyList(await api('history'))
    if(page===s.page&&order===ticket)el.innerHTML=html
  }catch(e){if(page===s.page)el.innerHTML=empty(esc(e.message))}
}
export async function libraryAction(key,cb){
  if(['login','register','logout'].includes(key)&&(active()||s.room))return toast('请先结束当前对局或退出房间，再切换账号')
  if(key.startsWith('record-')){
    const g=await api('history/'+key.slice(7))
    return cb.entry(()=>cb.loadRecord(g))
  }
  if(key.startsWith('puzzles-')){
    const item=puzzles[Number(key.slice(8))]
    return cb.entry(()=>cb.start({mode:'PUZZLE',side:1,level:'HARD',seconds:300,fen:item.fen}))
  }
  if(key.startsWith('openings-')){
    const info=openings[Number(key.slice(9))]
    const steps=await api('line',{moves:info.moves})
    return cb.entry(()=>cb.loadRecord({mode:'LOCAL',rules:'CASUAL',red:{name:'红方'},black:{name:'黑方'},initialMs:600000,initialFen:START,fen:steps.at(-1).fen,steps,reviews:[]},info))
  }
  switch(key){
    case 'refresh':return library(s.page)
    case 'profile':return openProfile()
    case 'login':case 'register':return openLogin(key)
    case 'logout':{
      await api('logout',{});cb.reset();forget()
      const login=await api('guest',{});remember(login);s.user=login.player
      close();cb.hall();toast('已退出登录');return
    }
    case 'pause-sync':case 'resume-sync':
      await api('sync',{paused:key==='pause-sync'});await openProfile();return
    case 'puzzles':case 'openings':$('#library').innerHTML=study(key);return
    case 'hall':location.hash='hall';return
  }
}
