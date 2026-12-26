import {START} from './position.js'
export const puzzles=[
 {name:'双车错',kind:'一步绝杀',fen:'4k4/3R2R2/9/9/9/9/9/9/9/5K3 w - - 0 1',tip:'两车在肋线互相保护，注意借帅封住将门。'},
 {name:'重炮',kind:'一步绝杀',fen:'4k4/3R5/9/9/3C5/9/9/4C4/9/5K3 w - - 0 1',tip:'把两门炮调到中路，让前炮充当炮架。'},
 {name:'侧翼封锁',kind:'一步困毙',fen:'4k4/3R2R2/9/9/9/9/9/9/9/3K5 w - - 0 1',tip:'左右肋线同时封锁，黑将无步可走也算负。'},
 {name:'马后炮',kind:'一步绝杀',fen:'4k4/9/4N4/9/9/3C5/9/9/9/3K5 w - - 0 1',tip:'马封两翼，炮与马要在同一条线上。'},
 {name:'双车守关',kind:'一步绝杀',fen:'5k3/4R4/9/9/9/9/9/9/9/R2K5 w - - 0 1',tip:'控制黑将的退路，用另一辆车在底线将军。'},
 {name:'小卒渡河',kind:'残局实战',fen:'3ak4/9/9/3P1P3/9/9/9/9/9/5K3 w - - 0 1',tip:'双兵接近九宫，保留一步等待对手让出要点。'}
]
export const openings=[
 {name:'中炮对屏风马',kind:'中炮局',tip:'中炮直指中卒，黑方两马护中，形成稳固屏障。',moves:'h2e2 h9g7 h0g2 b9c7 i0h0 i9h9 g3g4 c6c5'},
 {name:'顺手炮',kind:'中炮局',tip:'双方同侧炮移至中路，早出直车争夺先手。',moves:'h2e2 h7e7 h0g2 h9g7 i0h0 i9h9 b0c2 b9c7'},
 {name:'仙人指路',kind:'挺兵局',tip:'先挺七兵，为左马开路，观察对方的阵型。',moves:'c3c4 b7c7 h2e2 c7c4 b0c2 h9g7'},
 {name:'飞相局',kind:'飞相局',tip:'先补中相，再出马稳住中路，适合从容调子。',moves:'c0e2 c6c5 b0c2 b9c7 h0g2 h9g7'},
 {name:'起马局',kind:'起马局',tip:'率先跃马守卫中兵，保留两翼出车的选择。',moves:'h0g2 c6c5 g3g4 b9c7 b0c2 h9g7'},
 {name:'过宫炮',kind:'过宫炮',tip:'右炮过宫至六路，配合左翼马车协调进攻。',moves:'h2d2 h9g7 h0g2 i9h9 i0h0 h7i7'}
].map(x=>({...x,fen:START}))
export const daily=puzzles[0]
