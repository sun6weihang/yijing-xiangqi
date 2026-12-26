// Isolated desktop smoke test. Run after mvn package with Java 17+, Node 22+ and Playwright.
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {createServer}=require('node:http')
const {mkdtemp,writeFile,readFile}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {resolve,join}=require('node:path')
const {randomUUID}=require('node:crypto')
const {setTimeout:wait}=require('node:timers/promises')
const assert=require('node:assert/strict')

;(async()=>{
 const dir=await mkdtemp(join(tmpdir(),'弈境 桌面测试-'))
 const java=process.env.YIJING_TEST_JAVA||'java'
 const jar=resolve(process.env.YIJING_TEST_JAR||'target/yijing.jar')
 const data=join(dir,'独立 data')
 const env={...process.env,YIJING_DATA:data,YIJING_PLATFORM_URL:'',YIJING_PLATFORM_TOKEN:'',YIJING_REVIEW_ENABLED:'true'}
 for(const k of Object.keys(env))if(/^(YIJING_(HOST|PORT)|SERVER_(ADDRESS|PORT))$/i.test(k))delete env[k]
 const children=[]
 function launch(){
   const child=spawn(java,['--enable-native-access=ALL-UNNAMED','-Dfile.encoding=UTF-8','-jar',jar,'--desktop'],
      {windowsHide:true,env,cwd:dir,stdio:['ignore','pipe','pipe']})
   children.push(child)
   let message=''
   child.stdout.on('data',b=>{message+=b})
   child.stderr.on('data',b=>{message+=b})
   return async()=>{
     for(let i=0;i<300;i++){
       const match=message.match(/Yijing  (http:\/\/127\.0\.0\.1:\d+)\//)
       if(match)return {url:match[1],reused:message.includes('already running')}
       if(child.exitCode!==null)break
       await wait(100)
     }
     throw Error('Launcher did not report a usable address: '+message.slice(-900))
   }
 }
 async function stop(child){
   if(child.exitCode!==null||child.signalCode!==null)return
   const exited=once(child,'exit')
   child.kill('SIGTERM')
   await exited
 }
 const requests=[]
 const unrelated=createServer((req,res)=>{
   requests.push([req.method,req.url,!!req.headers.authorization])
   res.writeHead(200,{'Content-Type':'text/html'})
   res.end('<html>Unrelated application</html>')
 })
 let b
 try{
   try{
     unrelated.listen(18768,'127.0.0.1')
     await once(unrelated,'listening')
   }catch(e){
     if(e.code!=='EADDRINUSE')throw e
     unrelated.listen(0,'127.0.0.1')
     await once(unrelated,'listening')
   }
   const {mkdir}=require('node:fs/promises')
   await mkdir(data)
   const marker=join(data,'.desktop-port')
   await writeFile(marker,String(unrelated.address().port))
   const first=await launch()()
   assert.notEqual(new URL(first.url).port,'18768')
   assert.notEqual(new URL(first.url).port,String(unrelated.address().port))
   assert.equal(first.reused,false)
   assert.equal(await readFile(marker,'utf8'),new URL(first.url).port)
   const health=await (await fetch(first.url+'/health')).json()
   assert.equal(health.name,'弈境')
   assert.equal(health.status,'UP')
   const second=await launch()()
   assert.equal(second.reused,true)
   assert.equal(second.url,first.url)
   assert.deepEqual(requests,[['GET','/health',false]])
   console.log('PASS busy default, unrelated HTML response, free fallback port and repeated launch')
   process.env.YIJING_URL=first.url
   const {browser,page,errors}=require('./browser.cjs')
   b=await browser()
   const p=await page(b,1328,850)
   const click=selector=>p.locator(selector).first().click()
   const action=id=>click('[data-do="'+id+'"]')
   const seen=[]
   p.on('request',r=>{if(r.method()==='POST')seen.push(new URL(r.url()).pathname)})
   await click('#profile')
   await action('register')
   const name='测试棋手'+randomUUID().slice(0,6)
   const password=randomUUID()
   const fill=async()=>{
     await p.locator('#account [name=name]').fill(name)
     await p.locator('#account [name=password]').fill(password)
   }
   await fill()
   await p.route('**/health',route=>route.fulfill({status:200,contentType:'text/html',body:'<html>Unrelated application</html>'}))
   await click('#account button[type=submit]')
   await p.locator('.form-error').waitFor()
   assert.match(await p.locator('.form-error').textContent(),/当前地址没有运行弈境/)
   assert.deepEqual(seen,[])
   await action('close')
   await action('start')
   await p.locator('#notice').waitFor()
   assert.match(await p.locator('#notice').textContent(),/当前地址没有运行弈境/)
   assert.deepEqual(seen,[])
   console.log('PASS stale page blocked account and game POST before sending any data')
   await p.unroute('**/health')
   await click('#profile');await action('register');await fill()
   await click('#account button[type=submit]')
   await p.waitForFunction(n=>document.querySelector('#profile').innerText.includes(n),name)
   await click('#profile');await action('logout')
   await p.waitForFunction(()=>document.querySelector('#profile').innerText.includes('访客棋手'))
   await click('#profile');await action('login');await fill()
   await click('#account button[type=submit]')
   await p.waitForFunction(n=>document.querySelector('#profile').innerText.includes(n),name)
   await click('[data-choice="AI"]');await click('[data-choice="NORMAL"]')
   await p.selectOption('#time','180')
   await action('start')
   await p.locator('.match').waitFor()
   await click('[data-square="h2"]');await click('[data-square="e2"]')
   await p.locator('[data-step="2"]').waitFor()
   assert.ok(seen.includes('/api/register')&&seen.includes('/api/login')&&seen.includes('/api/games'))
   assert.deepEqual(errors,[])
   console.log('PASS register, sign out, sign in, 3-minute NORMAL game as red and computer reply')
 }finally{
   if(b)await b.close()
   for(const child of children)await stop(child)
   unrelated.close()
 }
})().catch(e=>{console.error(e);process.exitCode=1})
