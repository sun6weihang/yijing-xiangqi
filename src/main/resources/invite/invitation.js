const supplied=location.hash.slice(1)||new URLSearchParams(location.search).get('join')||''
const matched=supplied.match(/^([a-zA-Z0-9_-]{32})(?:\.(\d{6}))?$/)
const label=document.querySelector('h1'),note=document.querySelector('p'),again=document.querySelector('button')
async function enter(){
  again.hidden=true
  label.textContent='正在连接棋局'
  note.textContent='验证邀请后将打开联机对弈。'
  try{
    const response=await fetch('/invite',{method:'POST',credentials:'same-origin',redirect:'error',
      cache:'no-store',body:matched[1],signal:AbortSignal.timeout(15000)})
    if(response.status!==204){
      label.textContent='暂时无法进入'
      note.textContent=(await response.json()).message||'请向房主索取新的邀请。'
      again.hidden=response.status!==429
      return
    }
    const check=await fetch('/health',{credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(12000)})
    if(check.status===403){
      label.textContent='需要允许 Cookie'
      note.textContent='请用手机自带浏览器或 Edge 打开完整邀请链接，并允许本站 Cookie。'
      again.hidden=false
      return
    }
    if(!check.ok || (await check.json()).name!=='弈境')throw Error()
    if(matched[2])sessionStorage.setItem('inviteRoom',matched[2])
    else sessionStorage.removeItem('inviteRoom')
    sessionStorage.setItem('invited','1')
    location.replace('/#online')
  }catch{
    label.textContent='暂时连不上房主'
    note.textContent=location.protocol==='https:'?'请检查网络，并确认房主的异地联机窗口仍在运行。':'请确认与房主连接同一 Wi-Fi。若网络限制设备互访，请改用异地邀请。'
    again.hidden=false
  }
}
if(matched){
  history.replaceState(null,'','/i')
  again.onclick=enter
  enter()
}
