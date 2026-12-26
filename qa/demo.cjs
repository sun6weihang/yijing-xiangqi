// Replays real app interactions. Run via qa/isolated.mjs only, in a private browser.
// Video contains only the browser content. The cursor halo and chapter captions are presentation aids.
const {browser,page,out,errors,assert}=require('./browser.cjs')
const {randomUUID}=require('node:crypto')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {mkdirSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {setTimeout:wait}=require('node:timers/promises')
if(process.env.YIJING_ISOLATED!=='true')throw Error('Use node qa/isolated.mjs demo.cjs')
const folder=join(out,'demo')
mkdirSync(folder,{recursive:true})
const fps=24
const fast=process.env.DEMO_CHECK==='true'
const chapters=[]
let frames=0,p,encoder,closed
const item=selector=>p.locator(selector).first()
const action=key=>'[data-do="'+key+'"]'
const sq=code=>'[data-square="'+code+'"]'
const choice=value=>'[data-choice="'+value+'"]'
const ready=selector=>item(selector).waitFor()
const chapter=(no,label,sub)=>{
  console.log((frames/fps).toFixed(1),label,sub)
  chapters.push({no,label,sub,frame:frames})
}
async function capture(ms){
  const count=Math.round(ms*fps/1000)
  if(fast){frames+=count;return wait(Math.min(ms,60))}
  const start=performance.now()
  let k=0
  while(k<count){
    const frame=await p.screenshot({type:'jpeg',quality:96,timeout:7500})
    const end=Math.min(count,Math.max(k+1,Math.round((performance.now()-start)*fps/1000)))
    while(k<end){
      if(!encoder.stdin.write(frame))await once(encoder.stdin,'drain')
      frames++;k++
    }
    const delay=k*1000/fps-(performance.now()-start)
    if(delay>0)await wait(delay)
  }
}
async function point(x,y,press=false){
  await p.evaluate(({x,y,press})=>{
    let circle=document.getElementById('demo-halo')
    const plane=document.querySelector('dialog[open]')||document.body
    if(!circle){
      circle=document.createElement('i')
      circle.id='demo-halo'
      circle.setAttribute('aria-hidden','true')
      circle.style.cssText='pointer-events:none;position:fixed;left:0;top:0;width:30px;height:30px;z-index:2147483646;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 2px #143b35aa,0 2px 10px #142b2380;transition:transform .36s cubic-bezier(.35,.1,.3,1),background .16s;'
    }
    if(circle.parentNode!==plane)plane.appendChild(circle)
    circle.style.background=press?'#bd3a21c7':'#2b6c5545'
    circle.style.transform='translate('+(x-15)+'px,'+(y-15)+'px) scale('+(press?.73:1)+')'
  },{x,y,press})
}
async function aim(selector){
  const el=item(selector)
  await el.scrollIntoViewIfNeeded()
  const rect=await el.boundingBox()
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2
  await point(x,y)
  await p.mouse.move(x,y)
  await capture(425)
  return {x,y}
}
async function click(sel,after=420){
  const {x,y}=await aim(sel)
  await point(x,y,true);await capture(120)
  await item(sel).click()
  await point(x,y)
  await capture(after)
}
async function clearPointer(ms=2000){
  await p.evaluate(()=>document.getElementById('demo-halo')?.remove())
  await capture(ms)
}
async function save(name){
  await p.evaluate(()=>document.getElementById('demo-halo')?.remove())
  await p.screenshot({path:join(folder,name+'.png')})
}
const act=(key,ms)=>click(action(key),ms)
async function move(code,number){
  await click(sq(code.slice(0,2)),330);await click(sq(code.slice(2)),360)
  await ready('[data-step="'+number+'"]')
}
async function account(b,name){
  const pg=await page(b,1600,810,{reducedMotion:'no-preference'})
  await pg.locator('#profile').click()
  await pg.locator(action('register')).click()
  await pg.locator('input[name=name]').fill(name)
  await pg.locator('input[name=password]').fill(randomUUID())
  await pg.locator('#account button[type=submit]').click()
  await pg.waitForFunction(name=>document.querySelector('#profile').innerText.includes(name),name)
  return pg
}
async function joinRoom(code,watch){
  await act(watch?'watch-box':'join-box')
  await item('input[name=room]').pressSequentially(code,{delay:45})
  await capture(650)
  await click('#roomForm button',550)
  await ready('.code')
}
async function scenario(b){
  const [a,black,observer]=await Promise.all(['青石','松风','听雨'].map(n=>account(b,n)))
  await Promise.all([black,observer].map(pg=>pg.locator(choice('ONLINE')).click()))
  await a.locator('#notice').waitFor({state:'hidden'})
  p=a
  chapter(1,'对弈大厅','在弈境，你可以挑战电脑、和朋友同屏下棋，或创建联机房间。')
  await save('hall');await capture(3200)
  chapter(1,'人机对弈','选择高级难度，执红先行。棋盘、计时和搜索都由本机 Java 服务提供。')
  await click(choice('HARD'),800)
  await act('start',950)
  await ready('.match')
  chapter(1,'合法落点','点红炮查看可走位置。尝试斜走，棋局保持原样。')
  await click(sq('h2'),1100);await click(sq('f4'),1600)
  assert.equal(await p.locator('#steps button').count(),0)
  chapter(1,'电脑应手','炮二平五。电脑在时限内应手，双方棋钟交替计时。')
  await click(sq('e2'),2000);await ready('[data-step="2"]')
  await clearPointer(1100)
  chapter(1,'逐手评审','点回第一手，查看分数、等级、最佳着法和相对损失。')
  await click('[data-step="1"]',650);await ready('.grade');await save('review');await capture(2400)
  chapter(1,'人机悔棋','回到当前棋局，再点悔棋。棋盘、着法和评审一起回退。')
  await act('live',550);await act('undo',900);await ready('.empty-steps')
  await clearPointer(600)
  await act('new',500);await act('confirm',450);await ready('.setup')
  chapter(2,'本地双人','两位棋手共用一块棋盘。竞赛模式前 25 回合不能提和。')
  await click(choice('LOCAL'));await act('start');await act('draw',1900)
  chapter(2,'中文记谱','每次落子都会写入中文棋谱。这里走一段中炮对屏风马。')
  let n=0
  for(const m of ['h2e2','h9g7','h0g2','i9h9','i0h0','b9c7'])await move(m,++n)
  await clearPointer(800);await save('board')
  chapter(2,'只读回看','选择第五手还原当时的局面。回看期间不能落子，棋钟继续走。')
  await click('[data-step="5"]',1800)
  assert.equal(await item('#board button').getAttribute('aria-disabled'),'true')
  await act('live',600)
  chapter(2,'赛后报告','红方认输后，报告列出双方平均分、失误次数和评分最低的三手。')
  await act('resign');await act('confirm',650);await ready('.outcome')
  await clearPointer(1600);await save('report');await capture(1700)
  chapter(2,'导出棋谱','中文棋谱适合阅读。JSON 还保留了每手的局面和评审数据。')
  await click('dialog [data-do=export]',1650)
  const d=p.waitForEvent('download')
  await act('export-txt',500)
  assert.match((await d).suggestedFilename(),/\.txt$/)
  chapter(3,'局面研习','从对局记录回看完整棋谱，也可以到研习页练习开局与残局。')
  await click('[href="#history"]',1200);await ready('.history-row');await click('.history-row',700)
  await act('first',520);await act('last',620)
  await click('[href="#study"]',1100)
  chapter(3,'残局挑战','先暂停单机上报，观察一局结束后如何保留记录。')
  await click('#profile',470);await act('pause-sync',850);await ready('[data-do=resume-sync]');await act('close')
  await act('puzzles-3',700);await ready('.match')
  chapter(3,'马后炮','马封住两侧退路，红炮平到中路，借马作炮架实现绝杀。')
  await click(sq('d4'),950);await click(sq('e4'),1050)
  await ready('.outcome');assert.match(await item('.outcome').textContent(),/红方胜.*绝杀/)
  await clearPointer(1700);await act('close',400)
  chapter(3,'自动补传','新记录显示待补传。恢复上报后，后台会自动重试。')
  await click('[href="#history"]',1000);await ready('.history-row:first-child .QUEUED')
  await act('profile',600);await act('resume-sync',1300);await act('close',500)
  await act('refresh',1200);await ready('.history-row:first-child .SENT');await save('history')
  chapter(4,'联机房间','房主选择执红和练习模式，创建六位房间号。双方使用独立账号登录。')
  await click('[href="#hall"]',300);await act('new',300)
  await click(choice('ONLINE'));await click(choice('CASUAL'),550);await act('create-room',800)
  await ready('.code')
  const code=(await item('.code').textContent()).trim()
  assert.match(code,/^\d{6}$/)
  await clearPointer(1250)
  p=black
  chapter(4,'加入对局','黑方输入同一个房间号。双方都准备好后，服务端才开始计时。')
  await joinRoom(code,false);await act('ready',800)
  p=observer
  chapter(4,'只读观战','第三个窗口用房间号进入观战席，实时接收同一盘棋。')
  await joinRoom(code,true);await clearPointer(1100)
  p=a
  await act('ready',750);await ready('.match')
  chapter(4,'同步走棋','红方走炮二平五，切到黑方视角，棋盘自动翻转。')
  await move('h2e2',1);await clearPointer(550)
  p=black;await ready('[data-step="1"]');await capture(800);await move('h9g7',2)
  chapter(4,'断线重连','刷新黑方窗口，重新认证后恢复棋谱、轮次和剩余时间。')
  await clearPointer(800)
  await p.reload({waitUntil:'domcontentloaded'});await ready('[data-step="2"]');await capture(2350)
  p=a
  await move('h0g2',3);p=black;await ready('[data-step="3"]');await move('i9h9',4)
  p=observer
  chapter(4,'观战视角','四手棋都已同步。观众能查看棋谱和评审，不能落子或认输。')
  await ready('[data-step="4"]');await clearPointer(1600);await save('spectator');await capture(1650)
  assert.equal(await p.locator('[data-do=resign]').count(),0)
  p=a
  chapter(4,'协议和棋','练习模式下，红方提和，黑方同意。双方收到相同的终局结果。')
  await act('draw',450);await act('confirm',600)
  p=black;await ready('.offer');await capture(700);await click('.offer [data-do=draw]');await act('confirm',650)
  await ready('.outcome');await clearPointer(1100)
  p=a;await ready('.outcome')
  assert.equal(await item('.outcome').textContent(),await black.locator('.outcome').textContent())
  await clearPointer(1200);await act('close',400);await act('leave',400)
  chapter(5,'本地排行榜','内置平台逐手重放后计分。这里可以查看个人战绩和前 50 名棋手。')
  await click('[href="#ranking"]',1000);await ready('.rank-row.mine');await save('rank');await capture(2200)
  chapter(5,'开局研习','打开中炮对屏风马，回看关键着法，再从选中局面开始人机练习。')
  await click('[href="#study"]',420);await act('openings',950);await act('openings-0',800)
  await ready('[data-step="8"]');await act('prev',600);await act('practice',950)
  await ready('[data-do=undo]');await clearPointer(900)
  chapter(5,'弈境中国象棋','本机可离线练棋。已结束的对局保存在本地，随时可以回看。')
  await capture(3500)
  assert.deepEqual(errors,[])
}
;(async()=>{
 const b=await browser()
 if(!fast){
  encoder=spawn(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-an','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-crf','13','-preset','veryfast','-threads','4','-colorspace','bt709',join(folder,'screen.mp4')],{stdio:['pipe','ignore','inherit'],windowsHide:true})
  closed=once(encoder,'close')
 }
 try{
  await scenario(b)
  if(!fast)writeFileSync(join(folder,'scenes.json'),JSON.stringify({fps,frames,chapters},null,2))
  console.log('PASS walkthrough',frames,'frames',frames/fps,'seconds')
 }catch(e){
  if(p)await p.screenshot({path:join(folder,'failure.png')})
  throw e
 }finally{
  await b.close()
  if(encoder){encoder.stdin.end();const [code]=await closed;assert.equal(code,0)}
 }
})().catch(e=>{console.error(e);process.exitCode=1})
