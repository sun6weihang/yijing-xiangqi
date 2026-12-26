// Requires qa/isolated.mjs. YIJING_TEST_LAN optionally selects a private local adapter.
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {readFile,mkdtemp,writeFile,access}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {resolve,join}=require('node:path')
const {pathToFileURL}=require('node:url')
const {randomUUID}=require('node:crypto')
const {setTimeout:wait}=require('node:timers/promises')
const {browser,page,host,assert,errors,shot}=require('./browser.cjs')
const bind=process.env.YIJING_TEST_LAN||'127.0.0.1'
const direct=new URL(host)
const stamp=randomUUID().replaceAll('-','').slice(0,7),password=randomUUID()
function ui(p){
  const click=selector=>p.locator(selector).first().click()
  const see=selector=>p.locator(selector).first().waitFor()
  const action=name=>click('[data-do="'+name+'"]')
  const step=async(code,n)=>{
    for(const pos of [code.slice(0,2),code.slice(2)])await click('[data-square="'+pos+'"]')
    await see('[data-step="'+n+'"]')
  }
  async function register(name,friend){
    if(friend){
      await see('[data-do="create-room"]')
      await see('#account')
    }else await click('#profile')
    await action('register')
    await p.locator('input[name=name]').fill(name+stamp)
    await p.locator('input[name=password]').fill(password)
    await click('dialog [type=submit]')
    await p.waitForFunction(n=>document.querySelector('#profile')?.innerText.includes(n),name)
    if(!friend)await click('[data-choice="ONLINE"]')
    await see('[data-do="create-room"]')
  }
  return {click,see,step,action,register}
}
;(async()=>{
  assert.equal(process.env.YIJING_ISOLATED,'true')
  assert.equal(direct.hostname,'127.0.0.1')
  const dir=await mkdtemp(join(tmpdir(),'yijing-share-'))
  const card=join(dir,'card.html')
  const child=spawn(process.env.YIJING_TEST_JAVA||'java',['--enable-native-access=ALL-UNNAMED','-Dfile.encoding=UTF-8','-Xmx256m','-jar',
    resolve(process.env.YIJING_TEST_JAR||join(__dirname,'../target/yijing.jar')),'share','--server.port=0','--server.address='+bind,
    '--invite.game-port='+direct.port,'--invite.output='+card],
    {windowsHide:true,cwd:dir,stdio:['ignore','pipe','pipe']})
  let log='',b,background=[]
  for(const pipe of [child.stdout,child.stderr])pipe.on('data',d=>{log=(log+d).slice(-4500)})
  try{
    const start=Date.now()
    let codeHTML
    do{
      if(child.exitCode!==null || Date.now()-start>35000)throw Error('Cannot start share. '+log)
      try{codeHTML=await readFile(card,'utf8')}catch{}
      await wait(160)
    }while(!codeHTML?.includes('</html>'))
    const link=codeHTML.match(/<textarea[^>]*>([^\s<]+)<\/textarea>/)[1]
    const origin=new URL(link).origin
    assert.match(link,/\/i#[A-Za-z0-9_-]{32}$/)
    assert.equal(new URL(link).protocol,'http:')
    assert.equal(new URL(link).hostname,bind)
    assert.ok((await readFile(join(dir,'card.png'))).length>2000)
    console.log('PASS invitation and QR created for local network')
    b=await browser()
    const main=await page(b)
    const owner=ui(main)
    await owner.register('长风',false)
    await owner.action('create-room')
    await owner.see('.code')
    const code=(await main.locator('.code').textContent()).trim()
    assert.match(code,/^\d{6}$/)
    const local=await b.newPage({viewport:{width:1240,height:800}})
    const external=[]
    local.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
    local.on('pageerror',e=>errors.push(e.message))
    await local.goto(pathToFileURL(card).href)
    const original=await local.locator('img').getAttribute('src')
    await local.locator('input').fill('001')
    assert.ok(await local.locator('button').isDisabled())
    assert.equal(await local.locator('textarea').inputValue(),'')
    assert.ok(await local.locator('img').isHidden())
    await local.locator('input').fill('001230')
    assert.equal(await local.locator('textarea').inputValue(),link+'.001230')
    await local.locator('input').fill('')
    assert.equal(await local.locator('img').getAttribute('src'),original)
    assert.equal(await local.locator('textarea').inputValue(),link)
    await local.locator('input').fill(code)
    assert.equal(await local.locator('textarea').inputValue(),link+'.'+code)
    await local.locator('img').evaluate(img=>img.decode())
    const roomQR=await local.locator('img').getAttribute('src')
    assert.notEqual(roomQR,original)
    assert.equal(roomQR,await local.locator('#save').getAttribute('href'))
    assert.ok(await local.locator('img').evaluate(img=>img.naturalWidth>=500))
    assert.equal(await local.locator('figcaption').innerText(),'扫码加入房间 '+code)
    assert.deepEqual(external,[])
    console.log('PASS offline room QR, six digits including leading zeroes, partial and cleared input')
    if(bind==='127.0.0.1')await shot(local,'invitation')
    async function friend(visit,room=''){
      const q=await b.newPage({viewport:{width:390,height:844},locale:'zh-CN',reducedMotion:'reduce'})
      q.setDefaultTimeout(12000)
      q.on('pageerror',e=>errors.push(e.message))
      q.on('response',r=>{if(r.status()>=400)background.push([new URL(r.url()).pathname,r.status()])})
      if(!visit){
        const r=await q.goto(origin+'/',{waitUntil:'domcontentloaded'})
        assert.equal(r.status(),200)
        assert.match(await q.locator('body').textContent(),/需要房主邀请/)
        const rejected=await q.evaluate(async()=>{
          const get=async p=>(await fetch(p)).status
          const r=await fetch('/invite',{method:'POST',body:'not-an-invite'})
          return [r.status,await get('/health'),await get('/api/me'),await get('/ws'),await get('/app.js')]
        })
        assert.deepEqual(rejected,[403,403,403,403,403])
        console.log('PASS invitation required for game, assets, profiles and room connections')
      }
      await q.goto(link+room,{waitUntil:'domcontentloaded'})
      await q.waitForURL(origin+'/#hall',{waitUntil:'domcontentloaded'})
      await q.waitForFunction(()=>sessionStorage.getItem('session')&&document.querySelector('[data-do=create-room]'))
      const ticket=(await q.context().cookies()).find(c=>c.name.endsWith('yijingInvite'))
      assert.ok(ticket?.httpOnly && ticket.sameSite==='Strict')
      assert.equal(ticket.secure,false)
      console.log('PASS invited player entered the game')
      return q
    }
    const guest=await friend(false,'.'+code)
    assert.equal(await guest.evaluate(()=>sessionStorage.getItem('inviteRoom')),code)
    const status=await guest.evaluate(async()=>{
      return Promise.all(['/health','/api/platform/rankings','/audio/voice.wav','/audio/pines.mp3','/audio/cues.wav'].map(async p=>(await fetch(p)).status))
    })
    assert.deepEqual(status,[200,404,200,200,200])
    const g=ui(guest)
    await g.register('松影',true)
    await g.see('#roomForm')
    assert.equal(await guest.locator('#roomForm input').inputValue(),code)
    await g.click('#roomForm button')
    await g.see('.code')
    console.log('PASS invited player joined the host')
    assert.equal((await guest.locator('.code').textContent()).trim(),code)
    const observer=await friend(true)
    const o=ui(observer)
    await o.register('云帆',true)
    await o.action('watch-box')
    await observer.locator('input[name=room]').fill(code)
    await o.click('#roomForm button')
    await o.see('.code')
    console.log('PASS direct host plus invited mobile player and spectator in the same room')
    await owner.action('ready');await g.action('ready')
    for(const x of [owner,g,o])await x.see('.match')
    await owner.step('h2e2',1);await g.see('[data-step="1"]')
    await g.step('h9g7',2);await owner.see('[data-step="2"]')
    await o.see('[data-step="2"]')
    await guest.reload({waitUntil:'domcontentloaded'})
    await g.see('[data-step="2"]')
    await owner.step('h0g2',3)
    await g.see('[data-step="3"]')
    await g.step('i9h9',4)
    await o.see('[data-step="4"]');await owner.see('[data-step="4"]')
    assert.deepEqual(errors,[])
    assert.equal(await observer.locator('[data-do=resign]').count(),0)
    console.log('PASS four synchronized moves, refresh/rejoin, spectator, audio, room number and cookies')
  }catch(e){
    console.log('Request statuses',JSON.stringify(background.slice(-18)))
    if(b)for(const ctx of b.contexts())for(const p of ctx.pages()){
      if(p.url().startsWith('http'))console.log('Visible page',new URL(p.url()).pathname,(await p.locator('body').innerText({timeout:1200}).catch(()=>'' )).slice(-200))
    }
    throw e
  }finally{
    if(b)await b.close()
    if(child.exitCode===null && child.signalCode===null){
      const exit=once(child,'exit')
      await writeFile(card+'.stop','')
      await Promise.race([exit,wait(7500,undefined,{ref:false})])
      if(child.exitCode===null && child.signalCode===null){child.kill();await exit}
      await assert.rejects(access(card))
      console.log('PASS shared entrance closed and invitation removed')
    }
  }
})().catch(e=>{
  console.error(String(e.stack||e).replace(/https?:\/\/[^\s"']+/g,'[test URL]'))
  process.exitCode=1
})
