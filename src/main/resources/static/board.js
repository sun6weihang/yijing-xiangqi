export const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'
export const glyphs = { r:'車', n:'馬', b:'象', a:'士', k:'將', c:'砲', p:'卒', R:'车', N:'马', B:'相', A:'仕', K:'帅', C:'炮', P:'兵' }
export const color = ch => !ch ? 0 : ch === ch.toUpperCase() ? 1 : -1
export const sideName = n => n===1 ? '红方' : n===-1 ? '黑方' : '和棋'
export const coords = i => String.fromCharCode(97+i%9)+(9-Math.floor(i/9))
const position = i => [84+104*(i%9),87+104*Math.floor(i/9)]
const digits = '九八七六五四三二一'
export function unpack(fen) {
  const cells = []
  for (let ch of fen.split(' ')[0]) {
    if (ch === '/') continue
    if (/\d/.test(ch)) cells.push(...Array(Number(ch)).fill(''))
    else cells.push(ch)
  }
  return cells
}
function grid(flipped) {
  let lines='',marks='',numbers=''
  for (let i=0;i<=9;i++) lines+='M84 '+(87+i*104)+'h832'
  for (let i=0;i<=8;i++) {
    const x=84+i*104
    lines+='M'+x+' 87v416m0 104v416'
    numbers+='<text x="'+x+'" y="30">'+(flipped?digits[8-i]:i+1)+'</text><text x="'+x+'" y="1099">'+(flipped?9-i:digits[i])+'</text>'
  }
  lines+='M84 503v104M916 503v104M396 87l208 208M604 87L396 295M396 815l208 208M604 815L396 1023'
  for (const sq of [19,25,27,29,31,33,35,54,56,58,60,62,64,70]) {
    const [x,y]=position(sq)
    for (const dx of [-1,1]) for(const dy of [-1,1]) {
      if ((dx===-1 && x===84)||(dx===1 && x===916))continue
      marks+='M'+(x+dx*8)+' '+(y+dy*24)+'v'+(-dy*16)+'h'+(dx*16)
    }
  }
  return '<svg class="grid" aria-hidden="true" viewBox="0 0 1000 1110">'+
    '<g fill="none" stroke="currentColor"><rect x="76" y="79" width="848" height="952" stroke-width="5"/>'+
    '<path stroke-width="2.75" d="'+lines+'"/><path stroke-width="3" d="'+marks+'"/></g>'+
    '<g class="river" text-anchor="middle" fill="currentColor"><text x="290" y="580">楚 河</text><text x="710" y="580">汉 界</text></g>'+
    '<g text-anchor="middle" class="files" fill="currentColor">'+numbers+'</g></svg>'
}
export class Chessboard {
  constructor(element,click) {
    this.box=element
    this.click=click
    this.lastKey=''
    this.buttons=[]
    this.box.addEventListener('click',e=>{
      const sq=e.target.closest('[data-square]')
      if(sq) this.click(sq.dataset.square)
    })
    this.box.addEventListener('keydown',e=>{
      if(!e.target.matches('button'))return
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowDown:9,ArrowUp:-9}[e.key]
      if (!delta)return
      e.preventDefault()
      const target=this.buttons[this.buttons.indexOf(e.target)+delta]
      if(target){e.target.tabIndex=-1;target.tabIndex=0;target.focus()}
    })
  }
  draw({fen,flipped,selected,legal=[],last='',check=false,side,readonly=false,animate=true,hint=''}) {
    const key=[fen,flipped,selected,legal.join(''),last,check,side,readonly,hint].join('|')
    if (key===this.lastKey) return
    this.lastKey=key
    if (flipped!==this.flipped || this.buttons.length===0) {
      this.flipped=flipped
      this.box.innerHTML=grid(flipped)
      this.buttons=[]
      for (let i=0;i<90;i++) {
        const [x,y]=position(i)
        const btn=document.createElement('button')
        btn.className='point'
        btn.type='button'
        btn.tabIndex=i===67 ? 0 : -1
        btn.style.cssText='left:'+x/10+'%;top:'+y/11.1+'%'
        btn.dataset.square=coords(flipped?89-i:i)
        this.box.appendChild(btn)
        this.buttons.push(btn)
      }
      this.prev=null
    }
    const map=unpack(fen), targets=new Set(legal.filter(m=>selected && m.startsWith(selected)).map(m=>m.slice(2)))
    if (flipped) map.reverse()
    const from=this.buttons.findIndex(b=>b.dataset.square===last.slice(0,2))
    this.buttons.forEach((btn,i)=>{
      const p=map[i],s=btn.dataset.square
      btn.setAttribute('aria-label',s+(p?' '+sideName(color(p))+glyphs[p]:' 空位')+(targets.has(s)?' 可落子':''))
      btn.setAttribute('aria-pressed',String(s===selected))
      btn.setAttribute('aria-disabled',String(readonly))
      const moving=last.slice(2)===s && p && this.prev && this.prev[from]===p && this.prev[i]!==p
      if (!this.prev || this.prev[i]!==p) {
        btn.innerHTML=p?'<span class="stone '+(color(p)>0?'red':'black')+('rnck'.includes(p)?' traditional':'')+'"><span>'+glyphs[p]+'</span></span>':''
        if(moving && animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const [xa,ya]=position(from), [xb,yb]=position(i)
          btn.firstChild.animate([{transform:'translate('+((xa-xb)/.9)+'%,'+((ya-yb)/.9)+'%) scale(1.05)'},{transform:'translate(0,0)'}],{duration:190,easing:'cubic-bezier(.18,.64,.25,1)'})
        }
      }
      const classes=['point']
      if (p) classes.push('occupied')
      if (s===selected) classes.push('chosen')
      if (targets.has(s)) classes.push(p?'eat':'target')
      if (s===last.slice(0,2)) classes.push('departed')
      if (s===last.slice(2)) classes.push('arrived')
      if (s===hint.slice(0,2)||s===hint.slice(2)) classes.push('hinted')
      if (check && p.toLowerCase()==='k' && color(p)===side) classes.push('checked')
      btn.className=classes.join(' ')
    })
    this.prev=map
  }
}
let audio
export function clickSound(taken=false) {
  try {
    audio ||= new AudioContext()
    if(audio.state==='suspended')audio.resume()
    const t=audio.currentTime
    for (const [hz,duration,amplitude] of [[taken?320:445,.085,.14],[870,.045,.075],[1740,.025,.025]]) {
      const osc=audio.createOscillator(),volume=audio.createGain()
      osc.frequency.setValueAtTime(hz,t)
      osc.frequency.exponentialRampToValueAtTime(hz*.61,t+duration)
      volume.gain.setValueAtTime(amplitude,t)
      volume.gain.exponentialRampToValueAtTime(.0001,t+duration)
      osc.connect(volume).connect(audio.destination)
      osc.start(t);osc.stop(t+duration)
    }
  }catch{}
}
