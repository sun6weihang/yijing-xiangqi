// Node 22+. Run against an isolated test database. Creates three temporary accounts.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
const host = process.env.YIJING_URL || 'http://127.0.0.1:18766'
const slow = process.argv.includes('--real-time')
const stamp = randomUUID().replaceAll('-','').slice(0,8)
async function api(path,body,token){
  const res = await fetch(host+'/api/'+path,{method: body?'POST':'GET',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}, body:body?JSON.stringify(body):undefined})
  if (!res.ok) throw Error(res.status+' '+await res.text())
  return res.json()
}
const connections = []
async function connect(account){
  const socket = new WebSocket(host.replace(/^http/,'ws')+'/ws')
  connections.push(socket)
  const messages=[]
  socket.onmessage = e => messages.push(JSON.parse(e.data))
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject})
  const send=(type,extra={})=>socket.send(JSON.stringify({v:1,type,...extra}))
  async function until(test,ms=4500){
    const deadline=Date.now()+ms
    while(Date.now()<deadline){
      const which=messages.findIndex(test)
      if(which>=0)return messages.splice(which,1)[0]
      await wait(15)
    }
    throw Error('timeout '+test+' latest='+JSON.stringify(messages.slice(-1)).slice(0,600))
  }
  send('AUTH',{token:account.token})
  await until(x=>x.type==='AUTH_OK')
  const state=async test=>(await until(x=>x.type==='STATE' && test(x.room))).room
  const err=async code=>await until(x=>x.type==='ERROR'&&x.code===code)
  return {socket,send,until,state,err}
}
try {
  const [alice,bob,fan]=await Promise.all(['甲','乙','观'].map(name=>api('register',{name:name+stamp,password:randomUUID()})))
  const [a,b,c]=await Promise.all([alice,bob,fan].map(connect))
  const rules=slow?'XQ2020':'CASUAL'
  a.send('CREATE',{side:1,seconds:180,rules})
  const {code}=await a.state(r=>!r.guest)
  assert.match(code,/^[0-9]{6}$/)
  b.send('JOIN',{room:code})
  await b.state(r=>!!r.guest)
  c.send('WATCH',{room:code})
  await c.state(r=>r.watching&&r.watchers===1)
  a.send('READY');b.send('READY')
  const opened=await a.state(r=>!!r.view)
  assert.equal(opened.view.seat,1)
  assert.equal(opened.rules,rules)
  assert.equal(opened.view.game.rules,rules)
  if(slow) { a.send('DRAW');await a.err('DRAW_TOO_EARLY') }
  const gameId=opened.view.game.id
  b.send('MOVE',{move:'b9c7',seq:1});await b.err('TURN')
  c.send('MOVE',{move:'b0c2',seq:1});await c.err('READ_ONLY')
  a.send('UNDO');await a.err('NO_UNDO')
  for(let i=0;i<50;i++){
    switch(i%5){
      case 0:a.socket.send('{');break
      case 1:a.send('MOVE',{move:'a0z3',seq:1});break
      case 2:a.send('MOVE',{move:'a0a1',seq:4});break
      case 3:a.send('SHADOW');break
      case 4:a.send('SYNC',{v:2});break
    }
  }
  for(let i=0;i<50;i++)await a.until(m=>m.type==='ERROR')
  a.send('SYNC')
  const clean=await a.state(r=>!!r.view)
  assert.equal(clean.view.game.fen,opened.view.game.fen)
  assert.equal(clean.view.nextSeq,1)
  assert.equal(clean.view.game.steps.length,0)
  a.send('MOVE',{move:'h2e2',seq:1})
  const before=await b.state(r=>r.view?.nextSeq===2)
  assert.equal(before.view.side,-1)
  b.send('MOVE',{move:'b9c7',seq:1});await b.err('BAD_SEQ')
  b.send('MOVE',{move:'b9c7',seq:3});await b.err('BAD_SEQ')
  console.log('PASS seats, turn, seq, undo, read-only spectator and 50 invalid messages')
  b.socket.close()
  await a.state(r=>r.view?.clock.blackOffline>0)
  const began=Date.now()
  await wait(slow?20000:400)
  const back=await connect(bob)
  back.send('RESUME',{room:code})
  const resumed=await back.state(r=>r.view?.nextSeq===2)
  assert.equal(resumed.view.game.fen,before.view.game.fen)
  assert.deepEqual(resumed.view.game.steps,before.view.game.steps)
  assert.equal(resumed.view.side,-1)
  assert.equal(resumed.view.clock.blackOffline,0)
  assert.ok(Math.abs(before.view.clock.black-resumed.view.clock.black-(Date.now()-began))<1600)
  console.log('PASS reconnect after',Date.now()-began,'ms, position and clock')
  back.send('MOVE',{move:'b9c7',seq:2})
  await a.state(r=>r.view?.nextSeq===3)
  await c.state(r=>r.view?.nextSeq===3)
  if(slow) {
    back.socket.close()
    await a.state(r=>r.view?.clock.blackOffline>0)
    const started=Date.now()
    const end=await a.until(x=>x.room?.view?.game?.result,65000)
    const elapsed=Date.now()-started
    assert.equal(end.room.view.game.result.reason,'DISCONNECT')
    assert.equal(end.room.view.game.result.winner,1)
    assert.ok(elapsed>=59000 && elapsed<64000)
    console.log('PASS disconnect loss after',elapsed,'ms')
  } else {
    a.send('DRAW')
    await back.state(r=>r.view?.drawOffer===1)
    back.send('DRAW')
    const first=await a.state(r=>!!r.view?.game.result)
    const second=await back.state(r=>!!r.view?.game.result)
    assert.deepEqual(first.view.game.result,second.view.game.result)
    assert.equal(first.view.game.result.reason,'AGREED')
  }
  await wait(1600)
  const result=await api('platform/games/'+gameId,null,alice.token)
  assert.equal(result.rules,rules)
  assert.equal(result.steps.length,2)
  assert.equal(result.report.pending,0)
  console.log('PASS uploaded',result.result)
}finally{
  for(const socket of connections)socket.close()
}
