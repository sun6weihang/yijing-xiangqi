// Exercise real game commands on a throwaway Java server, with animation enabled.
const {browser,page,out,errors,assert}=require('./browser.cjs')
const path=require('node:path')
const cases=[
  ['horse-cannon','4k4/9/4N4/9/9/3C5/9/9/9/3K5','d4e4'],
  ['cannons','4k4/3R5/9/9/3C5/9/9/4C4/9/5K3','d5e5'],
  ['rooks','4k4/3R2R2/9/9/9/9/9/9/9/5K3','g8g9'],
  ['rooks','4k4/3R2R2/9/9/9/9/9/9/9/5K3','g8e8'],
  ['stable','4k4/8R/5R3/1N7/9/9/9/9/9/3K5','b6c8'],
  ['corner','3ak4/8R/5R3/1N7/9/9/9/9/9/3K5','b6d7'],
  ['fishing','4k4/9/2N6/9/9/9/9/9/R8/3K5','a1a9'],
  ['smother','3akn3/4a4/9/9/C8/9/9/9/9/3K5','a5a9'],
  ['face','5k3/9/9/9/8R/9/9/9/9/4K4','i5f5'],
  ['bolt','4k4/4a4/4b4/9/R8/9/4C4/9/9/3K5','a5a9'],
  ['double','4k4/9/4NR3/4R4/9/9/9/9/9/3K5','e7c8'],
  ['mate','4k4/3R5/4P4/9/9/3C5/9/9/9/5K3','d4e4'],
  ['horse-cannon','4k4/9/4N4/9/9/C1p1p4/9/9/9/3K5','a4e4']
]
async function patterns(p){
  const checked=await p.evaluate(async cases=>{
    const {api}=await import('./common.js'),{matePattern}=await import('./tactics.js')
    const {endScene,clearScene}=await import('./effects.js')
    const out=[]
    for(const [expected,layout,code] of cases)for(const black of [false,true]){
      const fen=black?layout.split('/').reverse().join('/').replace(/[a-z]/gi,c=>c.toLowerCase()===c?c.toUpperCase():c.toLowerCase())+' b':layout+' w'
      const move=black?code.replace(/\d/g,s=>9-Number(s)):code
      const initial=await api('games',{mode:'LOCAL',fen})
      if(matePattern(initial.game))throw Error('Ongoing game misclassified')
      const {game}=await api('games/'+initial.game.id,{type:'MOVE',move,seq:1})
      const pat=matePattern(game)
      if(game.result?.winner!==(black?-1:1)||pat?.key!==expected)throw Error([fen,move,expected,JSON.stringify(pat)].join(' '))
      if(matePattern({...game,result:{winner:0,reason:'REPETITION'}}))throw Error('A draw cannot be mate')
      if(matePattern({...game,result:{winner:1,reason:'STALEMATE'}}))throw Error('Stalemate cannot be mate')
      endScene(game,black)
      const el=document.querySelector('#effects [data-effect]')
      if(el.dataset.effect!==expected||!el.querySelector('.fx-aim.king')||!el.querySelector('.fx-line'))throw Error('Missing diagram for '+expected)
      clearScene()
      out.push(expected)
    }
    return out
  },cases)
  assert.equal(checked.length,cases.length*2)
  console.log('PASS',checked.length,'Java-adjudicated mates, both colors, including generic fallback and a capture')
}
async function gallery(p){
  const click=selector=>p.locator(selector).first().click()
  const records=()=>p.evaluate(async()=>{const {api}=await import('./common.js');return (await api('history')).map(g=>g.id)})
  const before=await records()
  await click('[href="#study"]')
  await click('[data-do=mates]')
  await p.locator('.lesson[data-do=mates-9]').waitFor()
  const names=await p.locator('.lesson h2').allTextContents()
  assert.deepEqual(names,['马后炮','重炮','双车错','卧槽马','挂角马','钓鱼马','铁门栓','闷宫','白脸将','双将'])
  await p.screenshot({path:path.join(out,'fx-gallery.png')})
  await click('.lesson[data-do=mates-0]')
  for(const [i,name] of names.entries()){
    const viewport=[[1440,900],[390,844],[320,667],[360,780],[768,1024],[900,820],[1024,768],[1280,720],[1920,1080],[412,815]][i]
    await p.setViewportSize({width:viewport[0],height:viewport[1]})
    await p.locator('#demo-effects .fx-scene').waitFor({state:'attached'})
    assert.equal(await p.locator('#modalTitle').textContent(),name)
    assert.equal(await p.locator('#demo-effects .fx-name i').allTextContents().then(chars=>chars.join('')),name)
    const dimensions=await p.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect()
      const board=rect('dialog .board'),stage=rect('#demo-effects'),dialog=rect('dialog')
      return [Math.abs(board.left-stage.left),Math.abs(board.top-stage.top),Math.abs(board.width-stage.width),Math.abs(board.height-stage.height),
        document.documentElement.scrollWidth-innerWidth,dialog.width-innerWidth,dialog.height-innerHeight,document.querySelector('dialog').scrollWidth-dialog.width]
    })
    assert.ok(dimensions.every(n=>n<1.5),name+' alignment '+dimensions)
    if(i===0||i===1||i===2||i===6||i===7){
      await p.evaluate(()=>document.querySelector('#demo-effects').getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=1690}))
      await p.screenshot({path:path.join(out,'fx-lesson-'+i+'.png')})
    }
    if(i!==names.length-1)await click('dialog .primary')
  }
  await click('dialog .secondary')
  await click('dialog .primary')
  await p.locator('#demo-effects [data-effect=horse-cannon]').waitFor()
  assert.equal(await p.locator('.fx-scene').count(),1)
  await click('dialog [data-do=close]')
  await p.emulateMedia({reducedMotion:'reduce'})
  await click('.lesson[data-do=mates-1]')
  assert.equal(await p.locator('dialog .point.checked').count(),1)
  assert.equal(await p.locator('dialog .fx-scene,dialog .secondary').count(),0)
  await click('dialog [data-do=close]')
  await p.emulateMedia({reducedMotion:'no-preference'})
  assert.deepEqual(await records(),before)
  await p.setViewportSize({width:1440,height:900})
  await click('[href="#hall"]')
  console.log('PASS 10 guided demonstrations, mobile alignment, rapid switch, reduced motion, no game history created')
}
async function exercise(p){
  const click=sel=>p.locator(sel).first().click()
  const act=op=>click('[data-do="'+op+'"]')
  const wait=sel=>p.locator(sel).first().waitFor({state:'attached'})
  const sq=cell=>click('[data-square="'+cell+'"]')
  const play=async move=>{await sq(move.slice(0,2));await sq(move.slice(2))}
  const scene=id=>wait('[data-effect="'+id+'"]')
  const count=sel=>p.locator(sel).count()
  const frame=async (name,time)=>{
    // Sample a deterministic point on the real CSS timeline for visual inspection.
    await p.evaluate(ms=>document.querySelector('.board-frame').getAnimations({subtree:true}).forEach(a=>{
      a.pause();a.currentTime=ms
    }),time)
    await p.screenshot({path:path.join(out,'fx-'+name+'.png')})
  }
  const load=async fen=>{
    await act('fen');await p.locator('[name="fen"]').fill(fen)
    await click('#fenForm button');await wait('[data-do="reset-fen"]')
    await act('start');await wait('.match')
  }
  await p.evaluate(()=>{
    window.fxLog=[]
    new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes){
      if(n.classList?.contains('take-fx'))window.fxLog.push('take')
      if(n.dataset?.effect)window.fxLog.push(n.dataset.effect)
    }}).observe(document.querySelector('.board-frame'),{subtree:true,childList:true})
  })
  await click('[data-choice=LOCAL]');await click('[data-choice=CASUAL]')
  await act('start');await wait('.match')
  await play('b2b9');await wait('.take-fx')
  assert.equal(await count('.shard .stone'),2)
  assert.equal(await count('[data-square=b9] .stone.red'),1)
  await frame('capture',278)
  await p.waitForSelector('.take-fx',{state:'detached'})
  await act('prev');await act('next');await wait('.take-fx')
  await act('flip')
  assert.equal(await count('.take-fx'),0)
  await act('draw');await wait('dialog[open] .fx-agree')
  await act('close')
  assert.equal(await count('.fx-scene'),0)
  await act('draw');await act('confirm');await scene('draw')
  assert.match(await p.locator('.fx-detail').textContent(),/同意和棋/)
  await frame('agreed',1320)
  await wait('dialog[open] .outcome')
  assert.deepEqual(await p.evaluate(()=>window.fxLog),['take','take','draw'])
  await act('replay-ending');await scene('draw')
  assert.equal(await count('.take-fx'),0)
  await act('report');await wait('dialog[open] .outcome')
  await act('close');await act('new')
  await click('[href="#study"]');await act('puzzles-3')
  await play('d4e4');await scene('horse-cannon')
  assert.equal(await count('.fx-line.guard'),2)
  assert.equal(await count('.fx-line.charge'),1)
  assert.equal(await count('.fx-line.blast'),1)
  assert.equal(await count('dialog[open]'),0)
  await frame('horse',1640)
  await wait('dialog[open] .outcome')
  assert.match(await p.locator('.fx-review').textContent(),/马后炮/)
  assert.equal(await p.evaluate(()=>window.fxLog.filter(x=>x==='horse-cannon').length),1)
  await p.screenshot({path:path.join(out,'fx-report.png')})
  await act('replay-ending');await scene('horse-cannon');await act('prev')
  await p.waitForTimeout(2900)
  assert.equal(await count('.fx-scene,dialog[open]'),0,'no delayed report while stepping through the record')
  await act('last');await act('flip');await act('report');await act('replay-ending')
  await scene('horse-cannon')
  assert.equal(await p.locator('.fx-aim.king').evaluate(el=>el.parentElement.getAttribute('transform')),'translate(500 1023)')
  await p.setViewportSize({width:390,height:844})
  await frame('flipped-phone',1570)
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390)
  await act('report');await act('close')
  await click('[href="#history"]');await click('.history-row');await wait('.match')
  assert.equal(await count('.fx-scene'),0,'loading a saved game must stay quiet')
  await act('report');await act('replay-ending');await scene('horse-cannon')
  await wait('dialog[open] .outcome');assert.match(await p.locator('.fx-review').textContent(),/马后炮/)
  await act('close');await act('new')
  await p.setViewportSize({width:1280,height:800})
  await load('4k4/9/9/9/9/9/9/9/4n4/3A1K3 w')
  await play('d0e1');await scene('draw')
  assert.match(await p.locator('.fx-detail').textContent(),/子力不足/)
  await wait('.take-fx')
  await frame('material',1500)
  await act('report');await act('close');await act('new')
  await load('4k4/9/3R5/9/9/9/9/9/9/5K3 w - - 119 61')
  await play('d7d6');await scene('draw')
  assert.equal(await p.locator('.fx-detail').textContent(),'自然限着')
  await act('report');await act('close');await act('new')
  await act('reset-fen');await act('start');await wait('.match')
  for(let n=0;n<8;n++){
    await play(['b0c2','b9c7','c2b0','c7b9'][n%4])
    await wait('[data-step="'+(n+1)+'"]')
  }
  await scene('draw')
  assert.equal(await p.locator('.fx-detail').textContent(),'重复局面')
  await act('report');await act('close');await act('new')
  console.log('PASS all four draw reasons: agreement, material, move limit and repetition')
  await load(cases[2][1]+' w')
  await play('d8d7');await scene('stalemate')
  assert.equal(await count('.fx-aim.king'),0)
  await act('report');await act('close');await act('new')
  await load(cases[2][1]+' w')
  await play('g8g9');await scene('rooks');await frame('rooks',1660)
  await act('report');await act('close');await act('new')
  await load(cases[1][1]+' w')
  await play('d5e5');await scene('cannons');await frame('cannons',1680)
  await act('report');await act('close');await act('new')
  await click('#settings');await click('[data-pref=motion]');await act('close')
  const before=await p.evaluate(()=>window.fxLog.length)
  await load(cases.at(-1)[1]+' w')
  await play('a4e4');await wait('dialog[open] .outcome')
  assert.equal(await count('.take-fx,.fx-scene,[data-do=replay-ending]'),0)
  assert.match(await p.locator('.fx-review').textContent(),/马后炮/)
  assert.equal(await p.evaluate(()=>window.fxLog.length),before)
  console.log('PASS capture, local agreement, rule draw, stalemate, mate, replay, cancellation, history, flip, phone and motion preference')
}
;(async()=>{
  const b=await browser()
  let p
  try{
    p=await page(b,1440,900,{reducedMotion:'no-preference'})
    p.setDefaultTimeout(9500)
    await gallery(p)
    await patterns(p)
    await exercise(p)
    assert.deepEqual(errors,[])
  }catch(e){if(p)await p.screenshot({path:path.join(out,'fx-failed.png')});throw e}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
