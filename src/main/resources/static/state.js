import {START} from './board.js'
export const state={
  page:'hall',user:null,view:null,cursor:null,selected:'',hint:'',flipped:false,room:null,
  busy:false,history:false,opening:null,puzzle:null,previous:null,preview:null,
  timeReceived:0,sound:localStorage.getItem('sound')!=='off',
  motion:localStorage.getItem('motion')!=='off',showHints:localStorage.getItem('hints')!=='off',
  opts:{mode:'AI',side:1,level:'NORMAL',seconds:600,rules:'XQ2020',fen:''}
}
export const chess=()=>state.view?.game
export const active=()=>!!state.view && !state.history && !chess().result
export const at=()=>state.cursor??chess()?.steps.length??0
export const shownFen=()=>state.view ? (at() ? chess().steps[at()-1].fen : chess().initialFen) : state.opts.fen||START
export const watching=()=>!!state.room?.watching
export const onTurn=()=>active() && !watching() && !state.view.thinking && state.cursor==null && (chess().mode==='LOCAL' || state.view.seat===state.view.side)
export const resetSelection=()=>{state.selected='';state.hint=''}

