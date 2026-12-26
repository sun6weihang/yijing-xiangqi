import {icon,esc,btn,ib,group,levels,seatName,timeControl,fmtTime,ruleName} from './common.js'
import {daily} from './content.js'
const seal='<span class="small-seal">弈</span>'
function levelBadge(n) {
  const d=['M2 18 10 6l8 12Z','M1 18 8 7l7 11ZM11 10l5-7 8 15h-8Z','M0 18 6 8l6 10ZM7 6l4-5 10 17h-7ZM17 6l3-3 8 15h-5Z'][n]
  return '<svg class="mount" width="26" height="19" viewBox="0 0 28 20" fill="currentColor" aria-hidden="true"><path d="'+d+'"/></svg>'
}
export function renderSetup(opt,user){
  const modes=group('mode',[['AI',icon('cpu')+'人机对弈'],['LOCAL',icon('users')+'本地双人'],['ONLINE',icon('globe')+'联机对弈']],opt.mode,'tabs')
  const level=group('level',Object.entries(levels).map(([v,label],i)=>[v,levelBadge(i)+label]),opt.level,'levels')
  const side=group('side',[[1,'<i class="chip red">帅</i>执红'],[-1,'<i class="chip">將</i>执黑'],[0,icon('flip',17)+'随机']],opt.side)
  const row=(name,markup)=>'<div class="option"><div class="caption">'+name+'</div>'+markup+'</div>'
  let body=''
  if(opt.mode==='AI')body+=row('对手难度',level)
  if(opt.mode==='LOCAL')body+='<div class="info-row">'+icon('users',23)+'<div><b>同屏对弈</b><p>两人轮流操作同一棋盘，红方先行。</p></div></div>'
  if(opt.mode!=='LOCAL')body+=row(opt.mode==='ONLINE'?'房主执子':'我的执子',side)
  body+=row('每方用时',timeControl(opt.seconds))
  body+=row('棋规标准',group('rules', [['XQ2020','竞赛 2020'],['CASUAL','练习模式']],
    opt.rules||'XQ2020'))
  if(opt.mode==='ONLINE'){
    body+='<div class="start-row">'+btn('create-room','创建房间','plus','primary wide')+'</div><div class="actions duo">'+btn('join-box','加入房间','users')+btn('watch-box','输入房号观战','eye')+'</div>'
    if(user?.kind!=='USER')body+='<p class="muted center sign-hint">联机需要登录，'+btn('login','登录 / 注册','','link')+'</p>'
  }else{
    body+='<div class="start-row">'+btn('start','开始对弈','go','primary wide')+'</div>'+
      '<div class="foot-links">'+btn('fen',opt.fen?'更换局面':'导入局面','upload','link')+'<i></i>'+
      (opt.fen?btn('reset-fen','标准开局','redo','link'):btn('how','对弈说明','help','link'))+'</div>'
  }
  return '<section class="paper setup"><div class="ink-head"><h1>对弈设置</h1>'+seal+'</div>'+modes+
    '<div class="options">'+body+'</div></section>'+
    (opt.mode==='ONLINE'?'':'<button type="button" class="daily paper" data-do="daily"><span class="mini-art"><i>車</i><i>帅</i></span>'+
    '<span class="daily-text"><strong>残局挑战</strong><small>'+daily.name+'<em>·</em>'+daily.kind+'</small></span>'+icon('next',20)+'</button>')
}
export function renderRoom(room,me) {
  const host=room.host.id===me.id
  const seat=(player,side,ready,online)=>'<div class="player-row"><i class="chip '+(side===1?'red':'')+'">'+(side===1?'帅':'將')+'</i><b>'+
    (player?esc(player.name):'等待加入')+'</b><span>'+(!player?'空席':!online?'重连中':ready?'已准备':'未准备')+'</span></div>'
  return '<section class="paper setup"><div class="ink-head"><h1>联机对弈</h1>'+seal+'</div><div class="options room">'+
    '<div class="caption">房间号 · '+fmtTime(room.seconds)+' / 方 · '+ruleName(room.rules)+'</div><div class="code">'+room.code+ib('copy-room','复制房间号','copy')+'</div>'+
    seat(room.host,room.hostSide,room.hostReady,room.hostOnline)+seat(room.guest,-room.hostSide,room.guestReady,room.guestOnline)+
    '<p class="muted">'+(room.watching?'你在观战席。':'你是'+(host?'房主，':'棋手，')+seatName(host?room.hostSide:-room.hostSide)+'。')+' 双方准备后自动开局。</p>'+
    (!room.watching?btn('ready', (host?room.hostReady:room.guestReady)?'等待对手准备':'准备就绪','check','primary wide',(host?room.hostReady:room.guestReady)?'disabled':''):'')+
    btn('leave','退出房间','back','secondary wide')+'</div></section>'
}
