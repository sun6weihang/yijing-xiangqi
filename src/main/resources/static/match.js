import {icon,btn,ib,esc,modes,fmtMs,reasons,outcome,sideName,ruleName} from './common.js'
import {state as s,chess,at,watching,active} from './state.js'
import {matePattern} from './tactics.js'
import {animatedResult} from './effects.js'
import {motionAllowed} from './position.js'
const seats=(v,g)=>[1,-1].map(side=>{
  const player=side===1?g.red:g.black
  const offline=side===1?v.clock.redOffline:v.clock.blackOffline
  return '<div class="seat '+(side===v.side && active()?'turn':'')+'"><div><i class="chip '+(side===1?'red':'')+'">'+(side===1?'帅':'將')+'</i><span class="truncate">'+
    (g.mode==='LOCAL'?sideName(side):(v.seat===side&&!s.history?'我':esc(player.name)))+'</span></div>'+
    '<strong id="clock'+side+'">'+fmtMs(side===1?v.clock.red:v.clock.black)+'</strong>'+
    (offline && active()?'<small data-offline="'+offline+'">断线重连中</small>':'')+'</div>'
}).join('<i class="vs">对</i>')
function stepButtons(g,index){
  if(!g.steps.length)return '<div class="empty-steps">'+icon('book',24)+'<span>落子后，这里会记录每一步棋</span></div>'
  let html='',turn=0
  for (const p of g.steps) {
    if (p.side===1 || turn===0) {
      if(turn)html+='</div>'
      html+='<div class="turn-row"><span>'+String(++turn).padStart(2,'0')+'</span>'+(p.side<0?'<i></i>':'')
    }
    const score=g.reviews[p.number-1]?.review?.score
    html+='<button type="button" class="'+(index===p.number?'current ':'')+(p.side===1?'red':'')+'" data-step="'+p.number+'">'+p.notation+
      (score!=null?'<i class="dot '+(score<60?'bad':score<75?'fair':'')+'" title="'+score+' 分"></i>':'')+'</button>'
  }
  return html+'</div>'
}
export function stepReview(g,index){
  const f=g.reviews[index-1]
  if(s.opening)return '<div class="review"><div class="review-title">'+icon('book')+'开局要点</div><p>'+esc(s.opening.tip)+'</p></div>'
  const r=f?.review
  return '<div class="review"><div class="review-title">'+icon('spark',18)+'AI 评审'+
    (r?'<span class="grade '+(r.score<60?'poor':'')+'"><b>'+r.score+'</b> 分 · '+r.grade+'</span>':'')+'</div>'+
    (r?'<p>'+esc(r.comment)+'</p><div class="best">最佳 <b>'+esc(r.bestNotation)+'</b><span>损失 '+r.loss+'</span></div>':
      '<p>'+(f?.status==='DEGRADED'?'本手评审已降级，不影响对局。':f?'正在分析本手合法着法…':'每手落子后，查看评分和改进建议。')+'</p>')+'</div>'
}
function rulingNotice(v){
  const r=v.ruling
  if(!r||s.cursor!=null||s.history)return ''
  const title={EARLY_REPEAT:'前 25 回合重复',CHASE:'长捉',MATE_THREAT:'长杀',MIXED_ATTACK:'连续攻击'}
  const msg=r.responsible?title[r.reason]+'，'+sideName(r.responsible)+'须在 '+r.remaining+' 着内变着，否则判负。':
    '重复局面。若接下来 '+r.remaining+' 手双方均不变着，将判和。'
  return '<p class="ruling" role="alert">'+esc(msg)+'</p>'
}
export function renderMatch(){
  const g=chess(), v=s.view, i=at(), last=g.steps.length
  const title=s.opening?.name||(s.history?'棋局复盘':s.puzzle?.name||modes[g.mode])
  const end=!!g.result
  const watchingNow=watching()
  let status=end?outcome(g.result)+' · '+reasons[g.result.reason]:v.thinking?'电脑思考中…':sideName(v.side)+'行棋'
  if (v.check && !end)status+=' · 将军，请应将'
  if(s.cursor!=null)status='第 '+i+' 手 · 只读回看'
  if(s.opening)status=s.opening.kind
  const canDraw=g.mode==='LOCAL'||g.mode==='ONLINE'
  let foot=''
  if (s.opening) foot=btn('practice','从这一步练习','go','primary wide')+btn('to-library','返回研习','back','secondary wide')
  else if (end||s.history)foot='<div class="actions duo">'+btn('report','赛后报告','spark')+btn('export','导出棋谱','download')+'</div>'+
    (s.history?btn('to-history','回到对局记录','back','primary wide'):g.mode==='ONLINE'?btn('leave','返回大厅','back','primary wide'):btn('restart','再来一局','redo','primary wide'))
  else if(watchingNow)foot=btn('leave','离开观战','back','secondary wide')
  else if (s.cursor!==null)foot=btn('live','回到当前棋局','last','primary wide')
  else {
    const buttons=[]
    if(g.mode==='AI'||g.mode==='PUZZLE')buttons.push(btn('undo','悔棋','undo','utility',v.canUndo?'':'disabled'))
    if(canDraw) buttons.push(btn('draw',v.drawOffer===v.seat?'已求和':'和棋','users','utility',v.drawOffer===v.seat?'disabled':''))
    if(g.mode!=='ONLINE') buttons.push(btn('restart','重开','redo','utility'))
    if(g.mode==='PUZZLE')buttons.push(btn('hint','提示','spark','utility'))
    buttons.push(btn('resign','认输','flag','utility resign'))
    foot='<div class="play-actions">'+buttons.join('')+'</div>'
    if(g.mode==='ONLINE' && v.drawOffer && v.drawOffer!==v.seat) foot='<div class="offer">对方请求和棋'+btn('draw','同意','','link')+btn('decline','拒绝','','link red')+'</div>'+foot
  }
  return '<section class="paper match">'+
    '<div class="match-head"><h2>'+esc(title)+'</h2><div class="tools">'+ib('flip','翻转棋盘','flip')+ib('copy-fen','复制当前 FEN','copy')+(g.mode!=='ONLINE'||end?ib('new','新建对局','plus'):'')+'</div></div>'+
    (s.room?'<div class="room-meta">房间 '+s.room.code+ib('copy-room','复制房间号','copy')+'<span>'+icon('eye',15)+' '+s.room.watchers+(watchingNow?' · 观战中':'')+'</span></div>':'')+
    (s.opening?'':'<div class="rule-note">'+ruleName(g.rules)+'</div>')+
    (!s.opening?'<div class="seats">'+seats(v,g)+'</div>':'')+
    rulingNotice(v)+
    '<div class="line-head"><b>棋谱</b><span class="status '+(v.check?'warning':'')+'">'+esc(status)+'</span></div>'+
    '<div class="scroll-steps" id="steps">'+stepButtons(g,i)+'</div>'+
    '<div class="tools step-tools">'+ib('first','初始局面','first',i?'':'disabled')+ib('prev','上一步','prev',i?'':'disabled')+
    '<span>'+i+' / '+last+'</span>'+ib('next','下一步','next',i<last?'':'disabled')+ib('last','最新局面','last',i<last?'':'disabled')+'</div>'+
    stepReview(g,i)+'<div class="match-footer">'+foot+'</div></section>'
}
export function updateClock(){
  const v=s.view
  if(!v || s.page!=='hall' || !v.clock)return
  for (const side of [1,-1]) {
    const element=document.getElementById('clock'+side)
    if(!element)continue
    const remain=(side===1?v.clock.red:v.clock.black)-(active()&&v.side===side?performance.now()-s.timeReceived:0)
    element.textContent=fmtMs(remain)
    element.classList.toggle('low',remain<30000 && active())
  }
  document.querySelectorAll('[data-offline]').forEach(el=>{
    const diff=60000-(v.clock.serverTime+performance.now()-s.timeReceived-Number(el.dataset.offline))
    el.textContent='断线 · '+Math.max(0,Math.ceil(diff/1000))+' 秒'
  })
}
function endingNote(g){
  if(!animatedResult(g))return ''
  const pattern=matePattern(g)
  const text=pattern?.tip?'<div><strong>'+esc(pattern.title)+'</strong><p>'+esc(pattern.tip)+'</p></div>':''
  const replay=s.motion&&motionAllowed()?btn('replay-ending','重看终局','play','link'):''
  return text||replay?'<div class="fx-review'+(text?'':' replay-only')+'">'+text+replay+'</div>':''
}
export function reportBody(g,compact=false) {
  const report=g.report
  const stats=[report.red,report.black].map((p,i)=>'<div class="stat"><span>'+sideName(i?-1:1)+' · '+esc((i?g.black:g.red).name)+'</span><b>'+(p.count?p.average.toFixed(1):'—')+'</b><small>平均分　失误 '+p.mistakes+' 次</small></div>').join('')
  const pts=g.reviews.map((f,i)=>{
    if(!f.review)return null
    const sign=g.steps[i].side
    return [8+324*(i+1)/Math.max(1,g.steps.length),50-42*Math.tanh(f.review.value*sign/620)]
  }).filter(Boolean)
  const path='M8 50'+pts.map(p=>' L'+p[0]+' '+p[1]).join('')
  const graph=pts.length?'<div class="graph"><span>红优</span><span>黑优</span><svg viewBox="0 0 340 100" role="img" aria-label="逐手局面估值曲线"><path stroke="#aab4a7" stroke-dasharray="4 4" d="M8 50H332"/><path fill="none" stroke="#286653" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="'+path+'"/></svg></div>':''
  const worst=report.worst.map(n=>{
    const p=g.steps[n-1],r=g.reviews[n-1].review
    return '<button class="worst" data-step="'+n+'"><small>第 '+n+' 手</small><b>'+p.notation+'</b><span>'+r.score+' 分</span>'+icon('next',16)+'</button>'
  }).join('')
  return '<div class="outcome">'+outcome(g.result)+'<small>'+reasons[g.result.reason]+' · '+g.steps.length+' 手</small></div>'+endingNote(g)+
    '<div class="stats">'+stats+'</div>'+graph+
    (report.pending?'<p class="muted">还有 '+report.pending+' 手正在评审，完成后更新。</p>':'')+
    (report.degraded?'<p class="muted">'+report.degraded+' 手评审降级，已从统计中排除。</p>':'')+
    (worst?'<div class="caption">评分最低的着法</div>'+worst:'<p class="muted">暂无可复盘的评分记录。</p>')+
    '<div class="actions duo">'+btn('close','查看棋局','eye')+btn('export','导出棋谱','download','primary')+'</div>'
}
