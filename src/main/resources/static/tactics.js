import {color,unpack} from './position.js'

const file=i=>i%9, row=i=>Math.floor(i/9)
const line=(a,b)=>a===b?0:file(a)===file(b)?9:row(a)===row(b)?1:0
const path=(from,to,style='strike')=>({from,to,style})

// The Java referee decides whether a check exists. Find the actual attackers
// on the resulting board, including a piece uncovered by the last move.
function attackMap(fen,win) {
  const cells=unpack(fen)
  const king=cells.indexOf(win===1?'k':'K')
  const depth=i=>win===1?row(i):9-row(i)
  const kind=i=>cells[i]?.toLowerCase()
  const ours=t=>cells.flatMap((p,i)=>color(p)===win&&kind(i)===t?[i]:[])
  const palace=i=>file(i)>=3&&file(i)<=5&&depth(i)>=0&&depth(i)<=2
  const gates=[king-1,king+1,king-9,king+9].filter(palace)
  const exits=gates.filter(i=>color(cells[i])!==-win)
  // For a possible king escape the original king square becomes empty.
  function between(a,b){
    const step=line(a,b)*Math.sign(b-a), list=[]
    if(step)for(let i=a+step;i!==b;i+=step)if(i!==king&&cells[i])list.push(i)
    return list
  }
  function horse(n,target){
    const dx=file(target)-file(n),dy=row(target)-row(n)
    if(Math.abs(dx*dy)!==2)return false
    const leg=n+(Math.abs(dx)===2?Math.sign(dx):9*Math.sign(dy))
    return leg===king||!cells[leg]
  }
  const clear=(a,b)=>line(a,b)&&!between(a,b).length
  const rooks=ours('r'),horses=ours('n'),cannons=ours('c')
  const attacks=[
    ...rooks.filter(r=>clear(r,king)),
    ...horses.filter(n=>horse(n,king)),
    ...cannons.filter(c=>line(c,king)&&between(c,king).length===1),
    ...ours('p').filter(p=>king===p-9*win||(row(p)===row(king)&&Math.abs(p-king)===1))
  ]
  const strike=a=>path(a,king,kind(a)==='n'?'leap':'strike')
  return {cells,king,depth,kind,ours,gates,exits,between,horse,clear,rooks,horses,cannons,attacks,strike}
}

export function checkPattern(fen,defender) {
  const {king,kind,attacks,between,strike}=attackMap(fen,-defender)
  const paths=attacks.flatMap(sq=>{
    if(kind(sq)!=='c')return [strike(sq)]
    const [screen]=between(sq,king)
    return [path(sq,screen,'charge'),path(screen,king,'blast')]
  })
  return {king,paths,attacks}
}

export function matePattern(game) {
  if(game.result?.reason!=='MATE')return null
  const win=game.result.winner
  const {cells,king,depth,kind,ours,gates,exits,between,horse,clear,rooks,horses,cannons,attacks,strike}=attackMap(game.fen,win)
  const result=(key,title,tip,paths)=>({key,title,tip,king,paths})
  const check=kindName=>attacks.find(i=>kind(i)===kindName)
  if(attacks.length>1)return result('double','双将','两子同时将军，对方无法同时化解。',attacks.map(strike))
  const c=check('c'), n=check('n'), r=check('r')
  if(c!=null){
    const [screen]=between(c,king)
    if(color(cells[screen])===win){
      const joined=[path(c,screen,'charge'),path(screen,king,'blast')]
      if(kind(screen)==='c')return result('cannons','重炮','前炮作架，后炮隔子将军。',joined)
      if(kind(screen)==='n' && Math.abs(screen-king)===2*line(screen,king)){
        const wings=exits.filter(g=>horse(screen,g))
        if(wings.length)return result('horse-cannon','马后炮','马锁住侧翼，炮借马作架将军。',
          [...wings.map(g=>path(screen,g,'guard')), ...joined])
      }
    }
    if(!exits.length)return result('smother','闷宫','宫门被守方自己的棋子堵住，炮隔子将军。',
      [...gates.map(g=>path(g,g,'lock')),path(c,king,'blast')])
  }
  if(n!=null && depth(king)===0 && file(king)===4){
    if(depth(n)===1&&Math.abs(file(n)-4)===2)
      return result('stable','卧槽马','马从底线旁的卧槽位将军，其他棋子封住退路。',[strike(n)])
    if(depth(n)===2&&Math.abs(file(n)-4)===1)
      return result('corner','挂角马','马踏九宫上角，直指底线中央的'+(win===1?'将':'帅')+'。',[strike(n)])
  }
  if(r!=null){
    for(const other of rooks){
      if(other===r)continue
      const gate=exits.find(g=>line(king,g)!==line(r,king)
        &&line(r,king)===line(other,g)&&clear(other,g))
      if(gate!=null)return result('rooks','双车错','一车封住退路，另一车在相邻线上将军。',
        [path(other,gate,'cover'),strike(r)])
    }
    for(const h of horses){
      if(depth(h)!==2||Math.abs(file(h)-4)!==2)continue
      const guarded=exits.filter(g=>horse(h,g))
      if(guarded.length===2 && guarded.some(g=>depth(g)===0)&&guarded.some(g=>depth(g)===1))
        return result('fishing','钓鱼马','马控制底线和宫心，车趁势将军。',
          [...guarded.map(g=>path(h,g,'guard')),strike(r)])
    }
    if(file(king)===4&&depth(king)===0&&row(r)===row(king)){
      for(const cannon of cannons.filter(i=>file(i)===4)){
        const blocks=between(king,cannon)
        if(blocks.length===2&&blocks[0]===king+9*win&&cells[blocks[0]]===(win===1?'a':'A'))
          return result('bolt','铁门栓','中炮牵住窝心'+(win===1?'士':'仕')+'，底车横将封门。',
            [path(cannon,blocks[0],'cover'),path(blocks[0],blocks[0],'lock'),strike(r)])
      }
    }
    const general=ours('k')[0]
    const facing=exits.find(g=>row(g)===row(king)&&file(g)===file(general)&&clear(general,g))
    if(facing!=null&&file(king)===file(r))
      return result('face','白脸将','借将帅不能照面的规则封住旁路，车沿直线将军。',
        [path(general,facing,'face'),strike(r)])
  }
  return result('mate','绝杀','',attacks.map(strike))
}
