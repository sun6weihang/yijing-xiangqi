import {icon} from './icons.js'
import {sideName} from './position.js'
export {icon,sideName}
export const $=selector=>document.querySelector(selector)
export const $$=selector=>Array.from(document.querySelectorAll(selector))
export const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
export const modes={AI:'人机对弈',LOCAL:'本地双人',ONLINE:'联机对弈',PUZZLE:'残局挑战'}
export const levels={EASY:'初级',NORMAL:'中级',HARD:'高级'}
export const reasons={MATE:'绝杀',STALEMATE:'困毙',RESIGN:'认输',TIMEOUT:'超时',DISCONNECT:'断线超时',AGREED:'双方同意和棋',MATERIAL:'子力不足',LIMIT:'自然限着',REPETITION:'重复局面',PERPETUAL:'单方长将判负',
  EARLY_REPEAT:'前 25 回合红方未变着',CHASE:'长捉未变着',MATE_THREAT:'长杀未变着',MIXED_ATTACK:'连续攻击未变着'}
export const ruleName=rules=>rules==='XQ2020'?'竞赛 2020':'练习模式'
export const seatName=n=>n===1?'执红':n===-1?'执黑':'随机'
export const outcome=r=>r.winner?sideName(r.winner)+'胜':'和棋'
export const fmtMs=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
export const fmtDay=ms=>new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(ms))
export const fmtTime=sec=>sec%60===0?(sec/60)+' 分钟':sec+' 秒'
export const btn=(key,label,ico,cls='secondary',extra='')=>'<button type="button" class="'+cls+'" data-do="'+key+'" '+extra+'>'+(ico?icon(ico,18):'')+label+'</button>'
export const ib=(key,label,ico,extra='')=>btn(key,'',ico,'icon-btn','title="'+label+'" aria-label="'+label+'" '+extra)
export function group(name,items,value,cls='') {
  return '<div class="choices '+cls+'" role="group">'+items.map(([k,label])=>'<button type="button" data-key="'+name+'" data-choice="'+k+'" aria-pressed="'+(value===k)+'">'+label+'</button>').join('')+'</div>'
}
export const timeOptions=[30,60,180,300,600,900,1800,3600]
export function timeControl(seconds){
  return '<div class="select-wrap">'+icon('clock',18)+'<select aria-label="每方用时" id="time">'+timeOptions.map(v=>'<option value="'+v+'" '+(v===seconds?'selected':'')+'>'+fmtTime(v)+' / 方</option>').join('')+'</select>'+icon('down',16)+'</div>'
}
let noticeId
export function toast(msg,ms=2600){
  const n=$('#notice')
  clearTimeout(noticeId);n.hidden=false;n.textContent=msg
  noticeId=setTimeout(()=>n.hidden=true,ms)
}
export function close(){ if($('#dialog').open)$('#dialog').close() }
export function modal(title,body,cls=''){
  const d=$('#dialog')
  d.className=cls
  $('#modal').innerHTML='<div class="modal-head"><h2 id="modalTitle">'+esc(title)+'</h2>'+ib('close','关闭','close')+'</div><div class="modal-body">'+body+'</div>'
  if(!d.open)d.showModal()
  d.scrollTop=0
}
export function token(){return sessionStorage.getItem('session')||localStorage.getItem('session')}
export function remember(login){
  localStorage.setItem('session',login.token);sessionStorage.setItem('session',login.token)
  sessionStorage.removeItem('match');sessionStorage.removeItem('room')
}
export function forget(){
  if(localStorage.getItem('session')===token())localStorage.removeItem('session')
  sessionStorage.removeItem('session');sessionStorage.removeItem('match');sessionStorage.removeItem('room')
}
const invited=sessionStorage.getItem('invited')==='1'
const wrongService=()=>Object.assign(new Error(invited?'邀请已过期或连接已变更，请向房主索取新链接。':'当前地址没有运行弈境。请双击 start.cmd，在新打开的页面操作。'),{code:'WRONG_SERVICE'})
const offline=()=>Object.assign(new Error(invited?'暂时连不上房主，请检查网络或重新打开完整邀请链接。':'无法连接弈境。请确认启动窗口仍在运行，或双击 start.cmd 重新打开。'),{code:'OFFLINE'})
async function verifyService(){
  // An old tab can outlive its Java process. Check the responder without sending user data.
  let response
  try{
    response=await fetch('/health',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(invited?12000:3200)})
  }catch{throw offline()}
  if(!response.ok || !response.headers.get('content-type')?.includes('application/json'))throw wrongService()
  const health=await response.json().catch(()=>null)
  if(health?.name!=='弈境'||health.status!=='UP'||health.protocol!==1)throw wrongService()
}
export async function api(path,data,timeout=6500){
  const identity=['login','register','guest'].includes(path)
  if(identity || path==='me' || path==='games')await verifyService()
  const headers={Accept:'application/json'}
  if(!identity && token())headers.Authorization='Bearer '+token()
  if(data!==undefined)headers['Content-Type']='application/json'
  let res
  try {
    res=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(invited?Math.max(timeout,15000):timeout),cache:'no-store',credentials:'same-origin',redirect:'error'})
  }catch{
    throw offline()
  }
  if(!res.headers.get('content-type')?.includes('application/json'))throw wrongService()
  const body=await res.json().catch(()=>null)
  if(!body)throw wrongService()
  if(!res.ok) throw Object.assign(new Error(body.message||'棋局服务返回错误（HTTP '+res.status+'），请查看启动窗口。'),{code:body.code||'FAILED',status:res.status})
  return body
}
export function download(name,text,type){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}))
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
export function notationText(g){
  const lines=['弈境 · 中国象棋',modes[g.mode]+'  '+new Date(g.createdAt).toLocaleString('zh-CN'),
    '红方 '+g.red.name+'    黑方 '+g.black.name,'棋规 '+ruleName(g.rules),'起始局面 '+g.initialFen,'']
  for(const p of g.steps){
    lines.push(p.number+'. '+sideName(p.side)+'  '+p.notation+'  '+p.move+'  '+(p.elapsedMs/1000).toFixed(2)+' 秒')
    const r=g.reviews[p.number-1]?.review
    if(r)lines.push('   '+r.score+' 分 · '+r.grade+'    建议 '+r.bestNotation+'    '+r.comment)
  }
  lines.push('',g.result?outcome(g.result)+' · '+reasons[g.result.reason]:'对局进行中','末局 '+g.fen)
  return lines.join('\r\n')
}
