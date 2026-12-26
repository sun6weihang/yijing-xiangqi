// Launch one private server and run the named acceptance scripts. This never uses the player's DB.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve,join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
const root=dirname(dirname(fileURLToPath(import.meta.url)))
const jar=resolve(process.env.YIJING_TEST_JAR||join(root,'target/yijing.jar'))
const dir=await mkdtemp(join(tmpdir(),'yijing-check-'))
const portServer=createServer()
portServer.listen(0,'127.0.0.1')
await once(portServer,'listening')
const port=portServer.address().port
await new Promise(r=>portServer.close(r))
const url='http://127.0.0.1:'+port
const java=process.env.YIJING_TEST_JAVA||'java'
const child=spawn(java,['--enable-native-access=ALL-UNNAMED','-Dfile.encoding=UTF-8','-Xmx512m','-jar',jar,
  '--server.port='+port,'--server.address=127.0.0.1','--YIJING_PLATFORM_URL=','--YIJING_PLATFORM_TOKEN=',
  '--YIJING_REVIEW_ENABLED=true','--YIJING_DATA='+join(dir,'data')],{cwd:dir,windowsHide:true,stdio:['ignore','pipe','pipe']})
let log=''
for(const pipe of [child.stdout,child.stderr])pipe.on('data',d=>log=(log+d).slice(-2200))
const start=Date.now()
const list=process.argv.slice(2)
const scripts=list.length?list:['browser.cjs','play.cjs','online.cjs','share.cjs','share-start.cjs','checks.cjs','opening.cjs','effects.cjs','audio.cjs','check-animation.cjs','rooms.mjs','realtime']
try{
  while(true){
    if(child.exitCode!==null||Date.now()-start>60000)throw Error('Cannot start private instance. '+log)
    try{
      const health=await (await fetch(url+'/health',{signal:AbortSignal.timeout(750)})).json()
      if(health.status==='UP')break
    }catch{}
    await wait(120)
  }
  console.log('Private Java service ready after',Date.now()-start,'ms')
  for(const arg of scripts){
    const name=arg==='realtime'?'rooms.mjs':arg
    if(!/^[a-zA-Z0-9_-]+\.[mc]js$/.test(name))throw Error('Unknown test '+name)
    console.log('Running',arg)
    const proc=spawn(process.execPath,[join(root,'qa',name),...(arg==='realtime'?['--real-time']:[])],
      {cwd:root,stdio:'inherit',windowsHide:true,env:{...process.env,YIJING_URL:url,YIJING_ISOLATED:'true'}})
    const [code]=await once(proc,'exit')
    if(code!==0)throw Error(arg+' exit '+code)
  }
}finally{
  if(child.exitCode===null && child.signalCode===null){
    const exited=once(child,'exit')
    child.kill('SIGTERM')
    await exited
  }
}
