// Windows launcher smoke test with a private game. Pinggy requires an explicit opt-in.
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {mkdtemp,copyFile,readFile,writeFile,mkdir,access}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {resolve,join,dirname}=require('node:path')
const {setTimeout:wait}=require('node:timers/promises')
const assert=require('node:assert/strict')
;(async()=>{
  if(process.platform!=='win32')return
  assert.equal(process.env.YIJING_ISOLATED,'true')
  const direct=new URL(process.env.YIJING_URL)
  assert.equal(direct.hostname,'127.0.0.1')
  const folder=await mkdtemp(join(tmpdir(),'弈境 联机启动-'))
  const data=join(folder,'独立 data')
  const backup=process.env.YIJING_TEST_PINGGY_START==='true'
  const launcher=backup?'备用联机.cmd':'同网联机.cmd'
  const mode=backup?'pinggy':'lan'
  await mkdir(data);await mkdir(join(folder,'target'))
  const root=resolve(__dirname,'..')
  for(const name of [launcher,'停止分享.cmd','share.cmd'])
    await copyFile(join(root,name),join(folder,name))
  await copyFile(resolve(process.env.YIJING_TEST_JAR||join(root,'target/yijing.jar')),join(folder,'target/yijing.jar'))
  await writeFile(join(data,'.desktop-port'),direct.port)
  const card=join(data,'share',mode+'.html')
  const env={...process.env,YIJING_DATA:data,YIJING_LAN_IP:'127.0.0.1'}
  const pathName=Object.keys(env).find(k=>k.toLowerCase()==='path')
  if(env.YIJING_TEST_JAVA)env[pathName]=dirname(resolve(env.YIJING_TEST_JAVA))+';'+env[pathName]
  function launch(command){
    const proc=spawn(process.env.ComSpec||'cmd.exe',['/d','/c',command,'--no-browser'],{cwd:folder,env,windowsHide:true,stdio:['ignore','pipe','pipe']})
    let log=''
    for(const pipe of [proc.stdout,proc.stderr])pipe.on('data',buf=>log=(log+buf).slice(-1000))
    const exit=once(proc,'exit').then(([status])=>({status,log}))
    const check=async()=>{
      const done=await Promise.race([exit,wait(25000,undefined,{ref:false})])
      assert.ok(done,'command did not finish: '+log)
      assert.equal(done.status,0,done.log)
    }
    const ready=async()=>{
      for(let i=0;i<(backup?700:200);i++){
        if(proc.exitCode!==null)throw Error('Launcher exited: '+log)
        const html=await readFile(card,'utf8').catch(()=>'')
        if(html.includes('</html>'))return html
        await wait(100)
      }
      throw Error('Invitation was not written: '+log)
    }
    return {check,ready}
  }
  const stop=async()=>launch('停止分享.cmd').check()
  let previous
  try{
    for(let n=0;n<2;n++){
      const running=launch(launcher)
      const html=await running.ready()
      assert.ok(html.includes(direct.origin+'/#hall'))
      const link=html.match(/<textarea[^>]*>([^\s<]+)<\/textarea>/)[1]
      if(previous)assert.notEqual(link.split(backup?'?join=':'#')[1],previous.split(backup?'?join=':'#')[1])
      if(backup){
        assert.ok(html.includes('最长 60 分钟'))
        const until=Number(html.match(/const expiry=(\d+)/)[1])
        assert.ok(until-Date.now()>3500000 && until-Date.now()<=3600000)
      }
      previous=link
      await launch(launcher).check()
      assert.equal(await readFile(card,'utf8'),html)
      await stop()
      await running.check()
      for(const path of [card,card+'.pid',card+'.stop',card+'.pending',join(data,'share',mode+'.png')])await assert.rejects(access(path))
      assert.equal((await fetch(direct.origin+'/health')).status,200)
    }
    console.log('PASS',mode,'Windows launcher, game port reuse, repeated open, stop, cleanup and invitation rotation')
  }finally{await stop()}
})().catch(e=>{console.error(e);process.exitCode=1})
