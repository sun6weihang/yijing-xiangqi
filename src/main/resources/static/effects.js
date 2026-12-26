import {position,unpack,motionAllowed,sideName} from './position.js'
import {matePattern,checkPattern} from './tactics.js'
import {esc,reasons} from './common.js'
import {sceneSound} from './sound.js'

// SVG and the board share a 1000 × 1110 viewBox. Only the drawing is flipped.
const xy=(sq,flip)=>position(flip?89-sq:sq)
const circle=([x,y],r)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>'
const at=([x,y],body)=>'<g transform="translate('+x+' '+y+')">'+body+'</g>'
function trajectory({from,to,style},flip) {
  const [x,y]=xy(from,flip),[a,b]=xy(to,flip)
  if(style==='lock')return at([a,b],'<path class="fx-lock" d="M-34-34 34 34M-34 34 34-34"/>')
  const horse=style==='guard'||style==='leap'
  const control=Math.abs(a-x)>Math.abs(b-y)?[a,y]:[x,b]
  const d='M'+x+' '+y+(horse?' Q'+control.join(' ')+' ':' L')+a+' '+b
  const line='<path pathLength="1" d="'+d+'"/>'
  const guard=['guard','cover','face'].includes(style)
  return '<g class="fx-line '+style+'"><g class="fx-edge">'+line+'</g><g class="fx-gold">'+line+'</g><g class="fx-flare">'+line+'</g>'+
    (guard?at([a,b],'<path class="fx-gate" d="M0-17 17 0 0 17-17 0Z"/>'):'')+'</g>'
}
function aim(point,cls) {
  const ticks=Array.from({length:4},(_,i)=>'<path transform="rotate('+(90*i)+')" d="M0 -52 -7 -68 0 -65 7 -68Z"/>').join('')
  return at(point,'<g class="fx-aim '+cls+'"><circle r="53"/><circle r="58" stroke-dasharray="61 30"/>'+ticks+'</g>')
}
function diagram(g,pattern,flip,id){
  const pieces=unpack(g.fen)
  const sources=pattern.attacks||[...new Set(pattern.paths.map(p=>p.from))]
  const highlight=[pattern.king,...sources]
  const holes=items=>items.map(i=>circle(xy(i,flip),46)).join('')
  // Cut the rays out around every occupied intersection, including cannon screens.
  // userSpaceOnUse also works for a single vertical/horizontal ray (zero area bounds).
  const mask=(id,items)=>'<mask id="'+id+'" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1110">'+
    '<rect width="1000" height="1110" fill="white"/><g fill="black">'+holes(items)+'</g></mask>'
  return '<svg class="fx-map" viewBox="0 0 1000 1110"><defs>'+mask(id+'-light',highlight)+
    mask(id+'-paths',pieces.flatMap((p,i)=>p?[i]:[]))+'</defs>'+
    '<rect width="100%" height="100%" class="fx-shade" mask="url(#'+id+'-light)"/>'+
    '<g mask="url(#'+id+'-paths)">'+pattern.paths.filter(p=>p.style!=='lock').map(p=>trajectory(p,flip)).join('')+'</g>'+
    sources.map(i=>aim(xy(i,flip),'source')).join('')+
    pattern.paths.filter(p=>p.style==='charge').map(p=>at(xy(p.to,flip),
      '<g class="fx-volley"><circle r="53"/><circle r="53"/></g>')).join('')+
    pattern.paths.filter(p=>p.style==='lock').map(p=>trajectory(p,flip)).join('')+
    aim(xy(pattern.king,flip),'king')+
    (pattern.attacks?at(xy(pattern.king,flip),'<g class="fx-warning"><circle r="61"/><circle r="61"/></g>'):'')+'</svg>'
}
// Choose a clear band for the brush lettering. Keep the attacking pieces,
// the king and the escape squares visible even after the board is rotated.
function titlePosition(pattern,flip){
  const points=[pattern.king,...pattern.paths.flatMap(p=>[p.from,p.to])].map(sq=>xy(sq,flip))
  const rows=points.map(pt=>pt[1])
  // Write vertically beside long files instead of cutting across the line of fire.
  if(Math.max(...rows)-Math.min(...rows)>580){
    for(const x of [800,200])if(points.every(pt=>Math.abs(pt[0]-x)>192))
      return {layout:'column',left:x/10+'%'}
  }
  const preferred=rows[0]<555?720:390
  let best=0,score=-Infinity
  for(let center=145;center<=965;center+=5){
    const room=Math.min(185,...rows.map(r=>Math.abs(center-r)))
    const value=room-Math.abs(center-preferred)*.08
    if(value>score){best=center;score=value}
  }
  return {middle:(best/11.1).toFixed(2)+'%'}
}
function harmony(){
  const arc='<path pathLength="1" d="M-245 14C-262-121-152-250-5-246Q137-244 211-119Q135-214 2-220C-125-224-219-125-245 14Z"/>'
  const rim='<path d="M-259 -16C-260-178-85-304 70-251M-267 3C-273-98-197-218-93-249" fill="none" stroke="#fbeaaf" stroke-width="3"/>'
  return '<svg class="fx-harmony" viewBox="-320 -320 640 640"><g class="fx-meet"><g fill="#a63727">'+arc+rim+
    '<circle cx="-235" cy="-110" r="15"/></g><g fill="#164b42" transform="rotate(180)">'+arc+rim+
    '<circle cx="-235" cy="-110" r="15"/></g></g></svg>'
}
function lettering(title,detail,seal=''){
  const letters=[...title].map((c,i)=>'<i style="--n:'+i+'">'+esc(c)+'</i>').join('')
  const leaves=Array.from({length:16},(_,i)=>'<i style="--x:'+(8+i*37%84)+'%;--y:'+(i%2?21:79)+'%;--n:'+i+'"></i>').join('')
  return '<div class="fx-legend"><div class="fx-ink"></div><div class="fx-dust">'+leaves+'</div>'+
    '<div class="fx-name">'+letters+(seal?'<b>'+seal+'</b>':'')+'</div>'+
    (detail?'<div class="fx-detail">'+esc(detail)+'</div>':'')+'</div>'
}

const timers=new WeakMap()
export function clearScene(root=document.getElementById('effects')){
  clearTimeout(timers.get(root))
  timers.delete(root)
  root.replaceChildren()
}
export function clearCheck(root,quickReply=false){
  const current=root?.querySelector('[data-effect="check"]')
  if(!current)return
  // A fast engine reply can land before the calligraphy is complete. Remove
  // outdated arrows immediately and let just the title finish its short fade.
  if(quickReply)current.querySelector('.fx-map')?.remove()
  else clearScene(root)
}
export function checkScene(fen,side,flip,root) {
  if(!root)return
  const pattern=checkPattern(fen,side)
  const body=diagram({fen},pattern,flip,root.id)+lettering('将军','',side===-1?'红':'黑')
  // Keep the river clear of the attacking line, even for a long central file.
  const points=[pattern.king,...pattern.paths.flatMap(p=>[p.from,p.to])].map(sq=>xy(sq,flip))
  const candidates=[[500,555],[250,555],[750,555],[250,420],[750,420],[250,690],[750,690]]
  const score=([x,y])=>{
    const distance=Math.min(...points.map(([a,b])=>Math.hypot((x-a)/2.55,y-b)))
    const cross=pattern.paths.some(p=>{
      const [a,b]=xy(p.from,flip),[c,d]=xy(p.to,flip)
      return Math.abs(a-x)<220&&a===c&&y>=Math.min(b,d)&&y<=Math.max(b,d)
    })
    return Math.min(165,distance)-(cross?130:0)-Math.abs(x-500)*.08-Math.abs(y-555)*.12
  }
  const [x,y]=candidates.sort((a,b)=>score(b)-score(a))[0]
  return play('fx-check '+(side===-1?'red':'black'),'check',body,1460,root,{left:x/10+'%',middle:y/11.1+'%'})
}
function play(type,key,body,duration,root=document.getElementById('effects'),placement={}){
  clearScene(root)
  const {middle='50%',left='50%',layout=''}=placement
  root.innerHTML='<div class="fx-scene '+type+' '+layout+'" data-effect="'+key+'" style="--duration:'+duration+
    'ms;--middle:'+middle+';--left:'+left+'">'+body+'</div>'
  timers.set(root,setTimeout(()=>clearScene(root),duration))
  return duration
}
export function offerScene(view,animate=true){
  sceneSound('offer')
  if(!animate||!motionAllowed())return
  const detail=!view.seat?sideName(view.drawOffer)+'请求和棋':view.drawOffer===view.seat?'等待对方回应':'对方请求和棋'
  return play('propose','offer',lettering('求和',detail),1550)
}
export function animatedResult(g){
  return g.result && (g.result.winner===0||['MATE','STALEMATE'].includes(g.result.reason))
}
export function endScene(g,flip,root=document.getElementById('effects'),animate=true){
  if(!animatedResult(g))return 0
  const result=g.result
  const pattern=matePattern(g)
  sceneSound(pattern?.key||(!result.winner?'draw':'stalemate'))
  if(!animate||!motionAllowed())return 0
  const board=root.previousElementSibling
  const rect=board.getBoundingClientRect()
  if(root.id==='effects'&&(rect.top< -rect.height*.15||rect.bottom>innerHeight+rect.height*.15))
    board.scrollIntoView({block:'center',behavior:'instant'})
  if(!result.winner)return play('peace','draw',harmony()+lettering('和棋',reasons[result.reason]),2300,root)
  const detail=sideName(result.winner)+'胜'+(g.steps.length?' · '+g.steps.at(-1).notation:'')
  if(result.reason==='STALEMATE')return play('blocked','stalemate',lettering('困毙',detail),1980,root)
  const scene=diagram(g,pattern,flip,root.id)+lettering(pattern.title,detail,pattern.key==='mate'?'胜':'绝杀')
  return play('victory',pattern.key,scene,2850,root,titlePosition(pattern,flip))
}
