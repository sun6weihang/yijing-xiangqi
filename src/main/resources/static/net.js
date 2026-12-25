import {token,toast} from './common.js'
let connection,attempt,timer,outgoing,handler,permanent=false,lastPing=0
export function disconnect(){
  permanent=true
  clearInterval(timer);clearTimeout(attempt)
  if(connection){connection.onclose=null;connection.onmessage=null;connection.close();connection=null}
  outgoing=null
}
export function transmit(type,extra={}){
  if(connection?.readyState!==WebSocket.OPEN){toast('正在连接房间，请稍候');return false}
  connection.send(JSON.stringify({v:1,type,...extra}))
  return true
}
export function join(action,callback){
  disconnect();permanent=false;handler=callback;outgoing=action
  establish()
}
function establish(){
  if(permanent)return
  const ws=connection=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws')
  ws.onopen=()=>{
    transmit('AUTH',{token:token()})
    lastPing=Date.now()
    timer=setInterval(()=>{
      if(Date.now()-lastPing>22000){ws.close();return}
      transmit('PING')
    },7000)
  }
  ws.onmessage=e=>{
    const message=JSON.parse(e.data)
    lastPing=Date.now()
    if(message.type==='AUTH_OK'){
      transmit(outgoing.type,outgoing)
    }else if(message.type==='STATE'){
      outgoing={type:message.room.watching?'WATCH':'RESUME',room:message.room.code}
      sessionStorage.setItem('room',JSON.stringify(outgoing))
      handler('state',message.room)
    }else if(['CLOSED','LEFT','REPLACED'].includes(message.type)){
      disconnect();sessionStorage.removeItem('room')
      handler('leave',message.type)
    }else if(message.type==='ERROR'){
      if(['NOT_FOUND','FORBIDDEN','FULL','AUTH','NEED_ACCOUNT','PLAYER','BAD_SIDE'].includes(message.code)){
        disconnect();sessionStorage.removeItem('room')
        handler('leave',message.code)
      }
      handler('error',message.message)
    }
  }
  ws.onclose=()=>{
    clearInterval(timer)
    if(!permanent){handler('offline');attempt=setTimeout(establish,1600)}
  }
}
