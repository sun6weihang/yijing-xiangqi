// Starts only its own Java processes and a loopback reference platform.
// No existing game DB, global settings, environment secrets or remote network are used.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
const jar=resolve(process.argv[2]||'target/yijing.jar')
const dir=await mkdtemp(join(tmpdir(),'yijing-qa-'))
const stats={startupMs:[],games:[],engine:[],comments:[],reviewMs:[]}
const children=new Set()
let token=''
const url=await freePort()
async function freePort(){
  const s=createServer()
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
  const site='http://127.0.0.1:'+s.address().port
  await new Promise(r=>s.close(r))
  return site
}
async function stop(child){
  if(child.exitCode!==null || child.signalCode!==null)return
  const exit=once(child,'exit')
  child.kill('SIGTERM');await exit
  children.delete(child)
}
async function start(site,folder,external='',enabled=true){
  const t=Date.now()
  const child=spawn(process.env.YIJING_TEST_JAVA||'java',['--enable-native-access=ALL-UNNAMED','-Xmx320m','-Dfile.encoding=UTF-8','-jar',jar,
    '--server.address=127.0.0.1','--server.port='+new URL(site).port,'--YIJING_DATA='+join(dir,folder),
    '--YIJING_REVIEW_ENABLED='+enabled,'--YIJING_PLATFORM_URL='+external,'--YIJING_PLATFORM_TOKEN='],
    {cwd:dir,windowsHide:true,stdio:['ignore','pipe','pipe']})
  children.add(child)
  let tail=''
  child.stdout.on('data',d=>{tail=(tail+d).slice(-1800)})
  child.stderr.on('data',d=>{tail=(tail+d).slice(-1800)})
  while(Date.now()-t<60000){
    if(child.exitCode!==null) throw Error(tail)
    try{
      const result=await fetch(site+'/health',{signal:AbortSignal.timeout(700)})
      if((await result.json()).status==='UP'){
        const home=await (await fetch(site+'/')).text()
        assert.ok(home.includes('弈境'))
        stats.startupMs.push(Date.now()-t)
        console.log('PASS startup to homepage',stats.startupMs.at(-1),'ms')
        return child
      }
    }catch{}
    await wait(100)
  }
  throw Error('startup timeout '+tail)
}
async function api(path,body,expect=200,host=url){
  const res=await fetch(host+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)})
  const text=await res.text()
  assert.equal(res.status,expect,path+' '+text.slice(0,220))
  return JSON.parse(text)
}
const waitFor=async(callback,limit=9500)=>{
  const t=Date.now()
  while(Date.now()-t<limit){const value=await callback();if(value)return value;await wait(110)}
  throw Error('timeout '+callback)
}
async function play(mode,fen,move,action,seconds=60,rules='XQ2020'){
  let v=await api('games',{mode,fen,seconds,side:1,level:'EASY',rules})
  const path='games/'+v.game.id
  if(move)v=await api(path,{type:'MOVE',move,seq:1})
  if(action)v=await api(path,{type:action})
  if(!v.game.result)v=await waitFor(async()=>{const state=await api(path);return state.game.result?state:null},13000)
  return v.game
}
// Simulate a novice playing black. Only the local referee provides legal moves.
async function fullOfflineGame(){
  let state=await api('games',{mode:'AI',seconds:300,side:-1,level:'NORMAL'})
  const path='games/'+state.game.id
  let seed=2020
  const reported=new Set()
  const pendingSince=new Map()
  const start=Date.now()
  while(true){
    assert.ok(Date.now()-start<120000,'offline game exceeded two minutes')
    for(const item of state.game.reviews){
      if(reported.has(item.number))continue
      if(!pendingSince.has(item.number))pendingSince.set(item.number,Date.now())
      if(item.status==='PENDING')continue
      assert.equal(item.status,'READY')
      const observed=Date.now()-pendingSince.get(item.number)
      assert.ok(observed<3000,'slow asynchronous review')
      assert.ok(item.review.comment.length>=15 && item.review.comment.length<=80)
      assert.equal(item.review.score,Math.round(100*Math.exp(-item.review.loss/190)))
      stats.reviewMs.push(observed)
      reported.add(item.number)
    }
    if(state.game.result && !state.game.report.pending)break
    if(!state.game.result && state.side===-1){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const move=state.legal[seed%state.legal.length]
      state=await api(path,{type:'MOVE',seq:state.nextSeq,move})
    }else{
      await wait(45)
      state=await api(path)
    }
  }
  assert.ok(reported.size>=4)
  assert.equal(reported.size,state.game.steps.length)
  assert.equal(state.game.report.worst.length,3)
  stats.offline={plies:reported.size,reason:state.game.result.reason,elapsed:Date.now()-start}
  console.log('PASS standard start to',stats.offline.reason,'without platform,',reported.size,'plies, all reviews ready')
  return state.game
}
async function received(game){
  let actual
  await waitFor(async()=>{const status=await api('history');return status.some(r=>r.id===game.id&&r.state==='SENT')})
  actual=await api('platform/games/'+game.id)
  const elapsed=Date.now()-game.endedAt
  assert.ok(elapsed<=10000)
  assert.equal(actual.rules,game.rules)
  assert.deepEqual(actual.result,game.result)
  assert.equal(actual.report.pending,0)
  stats.games.push({reason:game.result.reason,elapsed})
  return actual
}
let mock
try{
  let server=await start(url,'local')
  token=(await api('guest',{})).token
  const mate='4k4/9/4N4/9/9/3C5/9/9/9/3K5 w - - 0 1'
  const stale='4k4/3R2R2/9/9/9/9/9/9/9/3K5 w - - 0 1'
  let first
  for(const [fen,move,action,reason] of [
    [undefined,'h2e2','RESIGN','RESIGN'],[undefined,'c3c4','DRAW','AGREED'],
    [mate,'d4e4',undefined,'MATE'],[stale,'g8f8',undefined,'STALEMATE'],[undefined,undefined,undefined,'TIMEOUT']]){
    const game=await play('LOCAL',fen,move,action,reason==='TIMEOUT'?10:60,
      reason==='AGREED'?'CASUAL':'XQ2020')
    assert.equal(game.result.reason,reason)
    const rec=await received(game)
    if(!first)first=rec
    console.log('PASS game',reason,stats.games.at(-1).elapsed,'ms')
  }
  const rank=await api('rankings')
  assert.deepEqual(rank,await api('platform/rankings'))
  assert.equal(rank.mine.wins,3)
  assert.equal(rank.mine.draws,1)
  assert.equal(rank.mine.losses,1)
  assert.equal(rank.mine.wins+rank.mine.losses+rank.mine.draws,5)
  assert.equal((await api('platform/games',first)).duplicate,true)
  assert.deepEqual(await api('rankings'),rank)
  const bad=structuredClone(first);bad.steps[0].move='a3a4'
  assert.equal((await api('platform/games',bad,422)).code,'REPLAY_INVALID')
  assert.deepEqual(await api('rankings'),rank)
  console.log('PASS duplicate id, tamper rejected 422 and unchanged rankings')
  const strict=await api('games',{mode:'LOCAL',seconds:60,side:1})
  assert.equal(strict.game.rules,'XQ2020')
  assert.equal((await api('games',{mode:'LOCAL',rules:'unknown'},400)).code,'BAD_RULES')
  assert.equal((await api('games/'+strict.game.id,{type:'DRAW'},400)).code,'DRAW_TOO_EARLY')
  assert.deepEqual((await api('games/'+strict.game.id)).game,strict.game)
  const strictEnded=await api('games/'+strict.game.id,{type:'RESIGN'})
  const strictSaved=await received(strictEnded.game)
  assert.equal(strictSaved.rules,'XQ2020')
  const casual=await api('games',{mode:'LOCAL',seconds:60,side:1,rules:'CASUAL'})
  const casualEnded=await api('games/'+casual.game.id,{type:'DRAW'})
  assert.equal(casualEnded.game.result.reason,'AGREED')
  const casualSaved=await received(casualEnded.game)
  assert.equal(casualSaved.rules,'CASUAL')
  console.log('PASS XQ2020 early agreement rejected and CASUAL agreement accepted; both rules persisted')
  const fen=first.initialFen
  const {legal}=await api('rules',{fen})
  const baseline=await api('review',{fen,move:'h2e2'})
  for(let i=0;i<20;i++){
    const start=performance.now()
    const choice=await api('engine',{fen,level:'HARD',budgetMs:i===0?0:900})
    const took=Math.ceil(performance.now()-start)
    stats.engine.push({ms:took,depth:choice.depth,move:choice.move})
    assert.ok(legal.includes(choice.move) && took<=1200 && choice.elapsedMs<=1000)
    assert.deepEqual(await api('review',{fen,move:'h2e2'}),baseline)
    const rr=await api('review',{fen,move:legal[i]})
    assert.equal(rr.score,Math.round(100*Math.exp(-rr.loss/190)))
    assert.ok(rr.comment.length>=15 && rr.comment.length<=80)
    stats.comments.push({move:legal[i],...rr})
  }
  console.log('PASS 20 engine calls max',Math.max(...stats.engine.map(r=>r.ms)),'ms, 20 identical reviews')
  await stop(server)
  const accepted=new Set(),failed=new Set()
  let connected=false
  mock=createServer(async(req,res)=>{
    let raw=''
    for await(const b of req)raw+=b
    const data=JSON.parse(raw)
    assert.equal(req.method,'POST')
    assert.equal(data.id,req.headers['idempotency-key'])
    assert.ok(data.result&&data.steps.length&&data.reviews.length===data.steps.length)
    if(!connected){failed.add(data.id);res.writeHead(503);res.end();return}
    accepted.add(data.id);res.writeHead(201);res.end('{}')
  })
  mock.listen(0,'127.0.0.1');await once(mock,'listening')
  const external='http://127.0.0.1:'+mock.address().port
  server=await start(url,'offline',external)
  token=(await api('guest',{})).token
  const offline=[await fullOfflineGame(),await play('AI',mate,'d4e4'),await play('AI',stale,'g8f8')]
  await waitFor(async()=>failed.size===3)
  assert.deepEqual([...failed].sort(),offline.map(x=>x.id).sort())
  assert.equal((await api('sync')).queued,3)
  await stop(server)
  server=await start(url,'offline',external)
  assert.equal((await api('sync')).queued,3)
  const t=Date.now()
  connected=true
  await waitFor(async()=>(await api('sync')).sent===3,120000)
  stats.resendMs=Date.now()-t
  assert.deepEqual([...accepted].sort(),offline.map(x=>x.id).sort())
  console.log('PASS 3 offline games, real Java restart and resend',stats.resendMs,'ms')
  await stop(server)
  server=await start(url,'fallback','',false)
  token=(await api('guest',{})).token
  const degraded=await received(await play('LOCAL',undefined,'h2e2','RESIGN'))
  assert.equal(degraded.report.degraded,1)
  assert.equal(degraded.reviews[0].status,'DEGRADED')
  console.log('PASS reviewer stopped, game ended and delivered in degraded mode')
  await mkdir('qa/out',{recursive:true})
  await writeFile('qa/out/acceptance.json',JSON.stringify(stats,null,2))
}finally{
  if(mock)mock.close()
  for(const child of children)await stop(child)
}
