// Reproduce the first reply in a standard three-minute game, including undo.
const {browser,page,shot,errors,assert}=require('./browser.cjs')
;(async()=>{
 const b=await browser()
 try{
  const p=await page(b,1440,900)
  const click=selector=>p.locator(selector).first().click()
  const action=id=>click('[data-do="'+id+'"]')
  const choose=id=>click('[data-choice="'+id+'"]')
  const square=id=>click('[data-square="'+id+'"]')
  await choose('AI');await choose('EASY');await choose('CASUAL')
  await p.selectOption('#time','180')
  await action('start')
  await p.locator('.match').waitFor()
  const challenged=[]
  for(let i=0;i<12;i++){
   const from=i<6?'b2':'h2'
   await square(from);await square('e2')
   const move=p.locator('[data-step="2"]')
   await move.waitFor()
   const notation=await move.textContent()
   assert.match(notation,/^马(２进３|８进７)$/)
   assert.equal(await p.locator('[data-step="1"]').textContent(),i<6?'炮八平五':'炮二平五')
   assert.equal(await p.locator('[data-square="b0"]').textContent(),'马')
   assert.equal(await p.locator('[data-square="h0"]').textContent(),'马')
   assert.equal(await p.locator('[data-square="b7"]').textContent(),'砲')
   assert.equal(await p.locator('[data-square="h7"]').textContent(),'砲')
   challenged.push(notation)
   if(i===0){
    await p.locator('.review .grade').waitFor()
    await shot(p,'opening-knight')
   }
   await action('undo')
   await p.locator('.empty-steps').waitFor()
  }
  assert.deepEqual(errors,[])
  console.log('PASS 12 opening replies after undo, 6 per wing, both red horses and both black cannons preserved')
  console.log('PASS first move on b2e2:',challenged[0])
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
