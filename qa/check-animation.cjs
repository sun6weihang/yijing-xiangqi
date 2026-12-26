// Inspect the actual checkers, including discovered and double checks, on an isolated server.
const {browser,page,out,errors,assert}=require('./browser.cjs')
const {join}=require('node:path')
if(process.env.YIJING_ISOLATED!=='true')throw Error('Use node qa/isolated.mjs check-animation.cjs')
const checks=[
  ['车将军',['500 295'],['strike']],
  ['炮将军',['500 711'],['charge','blast']],
  ['马将军',['292 191'],['leap']],
  ['闪将',['500 815'],['strike']],
  ['吃子将军',['500 503'],['strike']],
  ['双将',['292 191','500 399'],['leap','strike']]
]
;(async()=>{
  const b=await browser()
  let p
  try{
    p=await page(b,1366,825,{reducedMotion:'no-preference'})
    p.setDefaultTimeout(8000)
    const click=sel=>p.locator(sel).first().click()
    const act=key=>click('[data-do="'+key+'"]')
    const wait=sel=>p.locator(sel).first().waitFor({state:'attached'})
    const sq=pos=>click('[data-square="'+pos+'"]')
    const play=async move=>{await sq(move.slice(0,2));await sq(move.slice(2))}
    const records=()=>p.evaluate(async()=>{const {api}=await import('./common.js');return (await api('history')).map(g=>g.id)})
    const before=await records()
    const snap=async(name,ms,stage='#demo-effects')=>{
      await p.evaluate(({ms,stage})=>{
        document.querySelector(stage).parentElement.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=ms})
      },{ms,stage})
      await p.screenshot({path:join(out,'check-'+name+'.png')})
    }
    const examine=async(sel,king,attackers,lines,side)=>{
      await wait(sel+' .fx-check')
      const scene=p.locator(sel+' .fx-check')
      assert.equal(await scene.getAttribute('data-effect'),'check')
      assert.equal(await scene.locator('.fx-name').textContent(),'将军'+side)
      assert.equal(await scene.locator('.fx-aim.king').evaluate(el=>el.parentElement.getAttribute('transform')),'translate('+king+')')
      assert.deepEqual((await scene.locator('.fx-aim.source').evaluateAll(nodes=>nodes.map(el=>el.parentElement.getAttribute('transform')))).sort(),
        attackers.map(pos=>'translate('+pos+')').sort())
      assert.deepEqual((await scene.locator('.fx-line').evaluateAll(nodes=>nodes.map(el=>el.classList[1]))).sort(),[...lines].sort())
      assert.equal(await scene.locator('.fx-warning circle').count(),2)
      assert.equal(await scene.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
    }
    await click('[href="#study"]');await wait('[data-do=checks-0]')
    await p.screenshot({path:join(out,'check-entry.png')})
    await act('checks-0')
    for(const [i,[name,sources,paths]] of checks.entries()){
      const [width,height]=[[1366,825],[390,844],[320,667],[1440,900],[390,844],[1440,900]][i]
      await p.setViewportSize({width,height})
      await examine('#demo-effects','500 87',sources,paths,'红')
      assert.equal(await p.locator('#modalTitle').textContent(),name)
      if(i===4){
        assert.equal(await p.locator('dialog .take-fx').count(),1)
        assert.equal(await p.locator('dialog .take-title').count(),0)
      }
      await snap('lesson-'+i,i===4?406:674)
      const layout=await p.evaluate(()=>{
        const rect=sel=>document.querySelector(sel).getBoundingClientRect()
        const board=rect('dialog .board'),stage=rect('#demo-effects'),title=rect('#demo-effects .fx-legend')
        return [Math.abs(board.left-stage.left),Math.abs(board.top-stage.top),Math.abs(board.width-stage.width),
          Math.abs(board.height-stage.height),board.left-title.left,title.right-board.right,document.documentElement.scrollWidth-innerWidth,
          document.querySelector('dialog').scrollWidth-rect('dialog').width]
      })
      assert.ok(layout.every(n=>n<1.5),name+' '+layout)
      if(i<checks.length-1)await click('dialog .primary')
    }
    await click('dialog .secondary');await wait('#demo-effects .fx-check')
    await click('dialog .primary');await wait('#demo-effects .fx-check')
    assert.equal(await p.locator('#modalTitle').textContent(),'车将军')
    await click('dialog [data-do=close]')
    await p.emulateMedia({reducedMotion:'reduce'})
    await act('checks-0');await wait('dialog .checked')
    assert.equal(await p.locator('dialog .fx-check,dialog .secondary').count(),0)
    await click('dialog [data-do=close]')
    await p.emulateMedia({reducedMotion:'no-preference'})
    assert.deepEqual(await records(),before)
    console.log('PASS 6 non-terminal check lessons, cannon screen, discovered and double attacks, capture, replay, phone layout, reduced motion and unchanged history')
    await click('[href="#hall"]');await click('[data-choice=LOCAL]');await click('[data-choice=CASUAL]')
    await act('fen')
    await p.locator('[name=fen]').fill('5k3/9/9/9/9/2r1P4/9/9/9/4K4 b')
    await click('#fenForm button');await wait('[data-do=reset-fen]')
    await act('start');await wait('.match')
    await p.evaluate(async()=>{
      const {calls}=await import('./audio/voice.js')
      window.spoken=[]
      const orig=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(at,from,duration){
        if(Math.abs(duration-calls.take[1])<.0001&&from===calls.take[0])spoken.push('吃')
        return orig.apply(this,arguments)
      }
    })
    await play('c4e4')
    await examine('#effects','500 1023',['500 607'],['strike'],'黑')
    await snap('black',624,'#effects')
    assert.deepEqual(await p.evaluate(()=>spoken),['吃'])
    await act('prev');await act('flip');await act('next')
    await examine('#effects','500 87',['500 503'],['strike'],'黑')
    await snap('flipped',484,'#effects')
    assert.deepEqual(await p.evaluate(()=>spoken),['吃','吃'])
    await sq('e0')
    assert.equal(await p.locator('.fx-check').count(),0)
    await sq('d0');await wait('[data-step="2"]')
    assert.equal(await p.locator('.checked').count(),0)
    assert.equal(await p.locator('.fx-check').count(),0)
    await act('prev')
    assert.equal(await p.locator('.fx-check').count(),0)
    await act('first');await act('next');await wait('#effects .fx-check')
    await p.waitForSelector('#effects .fx-check',{state:'detached'})
    assert.equal(await p.locator('.checked').count(),1)
    await act('first');await click('#settings');await click('[data-pref=motion]');await act('close');await act('next')
    assert.equal(await p.locator('.checked').count(),1)
    assert.equal(await p.locator('.fx-check,.take-title,.take-fx').count(),0)
    assert.deepEqual(await p.evaluate(()=>spoken),['吃','吃','吃','吃'])
    assert.deepEqual(errors,[])
    console.log('PASS black capture says 吃 once, mark follows the flipped king, next move is playable, no backward replay, fade cleanup and independent animation switch')
  }catch(e){
    if(p)await p.screenshot({path:join(out,'check-failed.png')})
    throw e
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
