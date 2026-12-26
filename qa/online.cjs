const {browser,page,shot,errors,assert}=require('./browser.cjs')
const {randomUUID}=require('node:crypto')
const stamp=randomUUID().replaceAll('-','').slice(0,6)
const password=randomUUID()
function tools(p){
 const click=sel=>p.locator(sel).first().click()
 const wait=sel=>p.locator(sel).first().waitFor()
 const action=name=>click('[data-do="'+name+'"]')
 const sq=cell=>click('[data-square="'+cell+'"]')
 const step=async(code,n)=>{await sq(code.slice(0,2));await sq(code.slice(2));await wait('[data-step="'+n+'"]')}
 const join=async(code,watch=false)=>{
   await action(watch?'watch-box':'join-box')
   await p.locator('input[name=room]').fill(code)
   await click('dialog form button')
   await wait('.code')
 }
 return{click,wait,action,sq,step,join}
}
async function sign(p,name){
 const {click,action,wait}=tools(p)
 await click('#profile')
 await action('register')
 await p.locator('input[name=name]').fill(name+stamp)
 await p.locator('input[name=password]').fill(password)
 await click('dialog [type=submit]')
 await p.waitForFunction(name=>document.getElementById('profile').innerText.includes(name),name)
 await click('[data-choice="ONLINE"]')
 await wait('[data-do="create-room"]')
}
;(async()=>{
 const b=await browser()
 let p,q,o
 try{
   const motion={reducedMotion:'no-preference'}
   ;[p,q,o]=await Promise.all([page(b,1440,900,motion),page(b,1280,810,motion),page(b,390,844,motion)])
   await Promise.all([sign(p,'山岚'),sign(q,'渡舟'),sign(o,'云松')])
   const a=tools(p),d=tools(q),c=tools(o)
   await a.click('[data-key="rules"][data-choice="CASUAL"]')
   await a.action('create-room')
   await a.wait('.code')
   const code=(await p.locator('.code').textContent()).trim()
   assert.match(code,/^\d{6}$/)
   await d.join(code);await c.join(code,true)
   await a.action('ready')
   await shot(p,'lobby')
   await d.action('ready')
   for(const x of [a,d,c])await x.wait('.match')
   assert.equal(await p.locator('[data-do=undo]').count(),0)
   assert.equal(await q.locator('[data-do=undo]').count(),0)
   assert.equal(await o.locator('[data-do=resign]').count(),0)
   await a.step('h2e2',1)
   await d.wait('[data-step="1"]')
   await d.step('h9g7',2)
   await a.wait('[data-step="2"]')
   await a.step('h0g2',3)
   await d.wait('[data-step="3"]')
   await q.reload({waitUntil:'domcontentloaded'})
   await d.wait('[data-step="3"]')
   await d.step('i9h9',4)
   await c.wait('[data-step="4"]')
   await shot(p,'online')
   await shot(o,'watch')
   for(const pg of [p,q,o])await pg.evaluate(async()=>{
     window.eventsSeen=[]
     window.soundsSeen=[]
     window.wordsSeen=[]
     const {cues}=await import('./audio/cues.js')
     const {calls}=await import('./audio/voice.js')
     const start=AudioBufferSourceNode.prototype.start
     AudioBufferSourceNode.prototype.start=function(time,offset,duration){
       const word=Object.values(calls).find(([from,len])=>Math.abs(from-offset)<.0001&&Math.abs(len-duration)<.0001)
       if(word)window.wordsSeen.push(word[2])
       else window.soundsSeen.push(Object.keys(cues).find(k=>Math.abs(cues[k][0]-offset)<.0001))
       return start.apply(this,arguments)
     }
     new MutationObserver(()=>{
       const event=document.querySelector('[data-effect]')
       if(event)window.eventsSeen.push([event.dataset.effect,event.querySelector('.fx-detail')?.textContent])
     }).observe(document.querySelector('#effects'),{childList:true})
   })
   await a.step('e2e6',5)
   await d.wait('[data-step="5"]')
   await c.wait('[data-step="5"]')
   await p.waitForTimeout(800)
   await d.step('g7e6',6)
   await a.wait('[data-step="6"]')
   await c.wait('[data-step="6"]')
   await p.waitForTimeout(800)
   for(const pg of [p,q,o]){
     assert.deepEqual(await pg.evaluate(()=>window.wordsSeen),['吃','吃'])
     assert.deepEqual(await pg.evaluate(()=>window.soundsSeen),['take','take'])
     await pg.evaluate(()=>{window.soundsSeen=[]})
   }
   console.log('PASS red and black captures each trigger one 吃 at both seats and spectator after reconnect')
   await a.action('draw');await a.action('confirm')
   await d.wait('.offer')
   await Promise.all([p,q,o].map(pg=>pg.waitForFunction(()=>window.eventsSeen.length>=1)))
   assert.deepEqual(await Promise.all([p,q,o].map(pg=>pg.evaluate(()=>window.eventsSeen[0]))),
     [['offer','等待对方回应'],['offer','对方请求和棋'],['offer','红方请求和棋']])
   await p.waitForTimeout(500)
   await shot(q,'fx-offer')
   await d.action('decline')
   await Promise.all([p,q,o].map(pg=>pg.waitForFunction(()=>!document.querySelector('.offer,[data-effect]')&&!document.querySelector('[data-do=draw]:disabled'))))
   assert.equal(await p.locator('.outcome').count(),0)
   await a.action('draw');await a.action('confirm')
   await d.wait('.offer')
   await d.click('.offer [data-do="draw"]'); await d.action('confirm')
   for(const x of [a,d,c])await x.wait('.outcome')
   for(const pg of [p,q,o]){
     assert.deepEqual(await pg.evaluate(()=>window.eventsSeen.map(e=>e[0])),['offer','offer','draw'])
     assert.deepEqual(await pg.evaluate(()=>window.soundsSeen),['offer','offer','draw'])
     assert.deepEqual(await pg.evaluate(()=>window.wordsSeen),['吃','吃'])
   }
   console.log('PASS offer, decline, second offer and agreed draw visuals and sounds once at each seat and spectator')
   assert.equal(await p.locator('.outcome').textContent(),await q.locator('.outcome').textContent())
   assert.match(await o.locator('.outcome').textContent(),/和棋/)
   await a.action('close');await a.action('leave')
   await a.wait('.setup')
   await p.waitForTimeout(1000)
   await a.click('[href="#ranking"]');await a.wait('.rank-row.mine')
   const cells=await p.locator('.rank-row.caption span').evaluateAll(els=>els.map(x=>Math.round(x.getBoundingClientRect().left+x.getBoundingClientRect().width/2)))
   const vals=await p.locator('.rank-row.mine>*').evaluateAll(els=>els.map(x=>Math.round(x.getBoundingClientRect().left+x.getBoundingClientRect().width/2)))
   assert.deepEqual(cells,vals)
   const ranking=await p.evaluate(async()=>{
     const result=await fetch('/api/rankings',{headers:{Authorization:'Bearer '+sessionStorage.getItem('session')}})
     return result.json()
   })
   const displayed=await p.locator('.rank-row:not(.caption)').evaluateAll(els=>els.map(el=>Array.from(el.children,c=>c.textContent)))
   assert.deepEqual(displayed,[ranking.mine,...ranking.top].map((x,i)=>[String(x.rank||'—'),x.name+(i===0?'（我）':''),...['wins','losses','draws','points'].map(k=>String(x[k]))]))
   await shot(p,'rank-verified')
   await a.click('[href="#study"]')
   await a.action('openings')
   await a.action('openings-0')
   await a.wait('[data-step="8"]')
   await a.action('prev')
   await shot(p,'opening')
   await a.action('practice')
   await a.wait('[data-do=undo]')
   assert.deepEqual(errors,[])
   console.log('PASS 3 pages: register, room, spectator, reload, agreed draw, rankings, opening practice')
 }catch(e){
  for(const [idx,pg] of [p,q,o].entries())if(pg)await shot(pg,'online-fail'+idx)
  throw e
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
