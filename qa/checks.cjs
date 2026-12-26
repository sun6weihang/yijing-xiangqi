// Browser checks for competition rulings, FEN, check indicators, clock, export and syncing.
const {browser,page,shot,errors,assert,out}=require('./browser.cjs')
const path=require('node:path')
const {readFile}=require('node:fs/promises')
;(async()=>{
 const b=await browser()
 let p
 try{
  p=await page(b)
  const click=sel=>p.locator(sel).first().click()
  const action=name=>click('[data-do="'+name+'"]')
  const wait=sel=>p.locator(sel).first().waitFor()
  const sq=id=>click('[data-square="'+id+'"]')
  const play=async (m,n)=>{await sq(m.slice(0,2));await sq(m.slice(2));await wait('[data-step="'+n+'"]')}
  const startFrom=async fen=>{
    await action('fen'); await p.locator('[name="fen"]').fill(fen)
    await click('#fenForm button');await wait('[data-do="reset-fen"]');await action('start');await wait('.match')
  }
  for (const [width,height] of [[320,667],[360,780],[390,844],[768,1024],[900,820],[1024,768],[1280,720],[1440,900],[1920,1080]]){
    await p.setViewportSize({width,height})
    for(const mode of ['ONLINE','LOCAL','AI']){
     await click('[data-choice="'+mode+'"]')
     const sizes=await p.evaluate(()=>({
       width:document.documentElement.scrollWidth,
       bounds:[...document.querySelectorAll('.board-frame,#panel,.choices button,.start-row button')].map(el=>{
         const r=el.getBoundingClientRect()
         return [r.left,r.right,r.bottom]
       })
     }))
     assert.equal(sizes.width,width)
     assert.ok(sizes.bounds.every(([x,r])=>x>=0&&r<=width+1),'horizontal overflow '+width+' '+mode)
     if(width>=1024)assert.ok(sizes.bounds.at(-1)[2]<=height,'start below fold '+width+' '+mode)
    }
  }
  console.log('PASS 9 viewports by 3 modes, no horizontal overflow')
  await p.setViewportSize({width:1440,height:900})
  await click('[data-choice=LOCAL]')
  await p.selectOption('#time','30')
  await action('start');await wait('.match')
  await wait('#clock1.low')
  await action('draw')
  assert.match(await p.locator('#notice').textContent(),/25 回合/)
  const cycle=['b0c2','b9c7','c2b0','c7b9']
  for(let i=0;i<12;i++)await play(cycle[i%4],i+1)
  await wait('.ruling')
  assert.match(await p.locator('.ruling').textContent(),/红方须在 2 着内变着/)
  await shot(p,'change')
  for(let i=12;i<15;i++)await play(cycle[i%4],i+1)
  await wait('.outcome')
  assert.match(await p.locator('.outcome').textContent(),/黑方胜.*红方未变着/)
  await click('dialog [data-do="export"]')
  const download=p.waitForEvent('download')
  await action('export-json')
  const file=path.join(out,'game.json')
  await (await download).saveAs(file)
  const data=JSON.parse(await readFile(file,'utf8'))
  assert.equal(data.rules,'XQ2020')
  assert.equal(data.result.reason,'EARLY_REPEAT')
  assert.equal(data.report.worst.length,3)
  assert.equal(data.steps.length,15)
  assert.equal(data.reviews.length,15)
  assert.equal(data.report.pending,0)
  console.log('PASS clock, draw restriction, prompt, result, JSON export and report')
  await action('new')
  await startFrom('4k4/9/3R5/9/9/9/9/9/9/5K3 w - - 0 1')
  await play('d7e7',1);await wait('.checked')
  assert.match(await p.locator('.status').textContent(),/将军，请应将/)
  await shot(p,'check')
  await action('resign');await action('confirm');await wait('.outcome');await action('close')
  await action('new')
  await click('#profile');await action('pause-sync');await wait('[data-do="resume-sync"]');await action('close')
  await startFrom('4k4/9/4N4/9/9/3C5/9/9/9/3K5 w - - 0 1')
  await play('d4e4',1);await wait('.outcome')
  assert.match(await p.locator('.outcome').textContent(),/红方胜.*绝杀/)
  await action('close');await click('[href="#history"]')
  await wait('.history-row:first-child .QUEUED');await shot(p,'queued')
  await action('profile');await action('resume-sync');await wait('[data-do="pause-sync"]');await action('close')
  for(let i=0;i<16&&await p.locator('.history-row:first-child .QUEUED').count();i++){
    await p.waitForTimeout(250);await action('refresh');await wait('.history-row')
  }
  await wait('.history-row:first-child .SENT')
  assert.deepEqual(errors,[])
  console.log('PASS FEN, check, mate, queued archive and restored sync')
 }catch(e){if(p)await shot(p,'checks-fail');throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
