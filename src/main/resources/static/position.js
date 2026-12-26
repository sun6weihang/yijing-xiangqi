export const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'
export const glyphs = { r:'車', n:'馬', b:'象', a:'士', k:'將', c:'砲', p:'卒', R:'车', N:'马', B:'相', A:'仕', K:'帅', C:'炮', P:'兵' }
export const color = ch => !ch ? 0 : ch === ch.toUpperCase() ? 1 : -1
export const sideName = n => n===1 ? '红方' : n===-1 ? '黑方' : '和棋'
export const coords = i => String.fromCharCode(97+i%9)+(9-Math.floor(i/9))
export const position = i => [84+104*(i%9),87+104*Math.floor(i/9)]
export const motionAllowed = () => !matchMedia('(prefers-reduced-motion: reduce)').matches
export function unpack(fen) {
  const cells = []
  for (let ch of fen.split(' ')[0]) {
    if (ch === '/') continue
    if (/\d/.test(ch)) cells.push(...Array(Number(ch)).fill(''))
    else cells.push(ch)
  }
  return cells
}
