package cn.yijing.chess;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * A board belongs to one game or one search. Red is positive, black is negative.
 * Cell zero is a9 (upper left). Moves carry no UI, network or timer state.
 */
public final class Board {
    public static final int RED = 1, BLACK = -1;
    public static final int K = 1, A = 2, B = 3, N = 4, R = 5, C = 6, P = 7;
    public static final int CAPACITY = 256;
    public static final String START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";
    private static final String LETTERS = " KABNRCP";
    private static final int[][] ORTH = {{0,-1},{0,1},{-1,0},{1,0}};
    private static final int[][] DIAG = {{1,1},{1,-1},{-1,1},{-1,-1}};
    private static final int[][] HORSE = {{1,2},{-1,2},{1,-2},{-1,-2},{2,1},{2,-1},{-2,1},{-2,-1}};
    private static final int[][][] RAYS = new int[90][4][];
    private static final int[][] KNIGHTS = new int[90][];
    private static final int[][] REVERSE_KNIGHTS = new int[90][];
    static {
        for (int i = 0; i < 90; i++) {
            int x = i % 9, y = i / 9;
            for (int d=0; d<4; d++) {
                int[] path = new int[9];
                int len = 0;
                for (int a=x+ORTH[d][0], b=y+ORTH[d][1]; inside(a,b); a+=ORTH[d][0],b+=ORTH[d][1])
                    path[len++] = b * 9 + a;
                RAYS[i][d] = Arrays.copyOf(path,len);
            }
            int[] targets = new int[16], attackers = new int[16];
            int len = 0;
            for (int[] h : HORSE) {
                int a = x+h[0], b = y+h[1];
                if (!inside(a,b)) continue;
                int leg = h[0] / 2 + h[1] / 2 * 9;
                targets[len] = attackers[len++] = b*9+a;
                targets[len] = i+leg;
                attackers[len++] = b*9+a-leg;
            }
            KNIGHTS[i] = Arrays.copyOf(targets,len);
            REVERSE_KNIGHTS[i] = Arrays.copyOf(attackers,len);
        }
    }
    private final int[] cells = new int[90];
    private int side, redKing, blackKing, quiet, full;

    private Board() {}
    public Board copy() {
        Board b = new Board();
        System.arraycopy(cells,0,b.cells,0,90);
        b.side=side; b.redKing=redKing; b.blackKing=blackKing; b.quiet=quiet; b.full=full;
        return b;
    }
    public Board forTurn(int color) {
        Board b=copy(); b.side=color; return b;
    }
    public int at(int cell) { return cells[cell]; }
    public int side() { return side; }
    public int king(int color) { return color==RED ? redKing : blackKing; }
    public int quiet() { return quiet; }
    public int fullMove() { return full; }
    private static boolean inside(int x, int y) { return x>=0 && x<9 && y>=0 && y<10; }
    private static boolean palace(int x,int y,int s) {
        return x>=3 && x<=5 && (s==RED ? y>=7 && y<=9 : y>=0 && y<=2);
    }
    public static boolean crossed(int y, int s) { return s==RED ? y<5 : y>=5; }
    public static String team(int s) { return s==RED ? "红方" : s==BLACK ? "黑方" : "和棋"; }
    public static String name(int p) {
        return String.valueOf((p>0 ? " 帅仕相马车炮兵" : " 将士象马车炮卒").charAt(Math.abs(p)));
    }
    public static Board parse(String fen) {
        if (fen == null || fen.length()>180) throw badFen();
        String[] f = fen.trim().split("\\s+");
        if (f.length != 2 && f.length != 6) throw badFen();
        Board b = new Board();
        b.side = switch(f[1]) { case "r","w" -> RED; case "b" -> BLACK; default -> throw badFen(); };
        b.full=1;
        if (f.length==6) {
            if (!f[2].equals("-") || !f[3].equals("-")) throw badFen();
            try { b.quiet=Integer.parseInt(f[4]); b.full=Integer.parseInt(f[5]); }
            catch (NumberFormatException ex) { throw badFen(); }
            if (b.quiet<0 || b.quiet>1_000_000 || b.full<0 || b.full>1_000_000) throw badFen();
            b.full = Math.max(1,b.full);
        }
        String[] rows=f[0].split("/",-1);
        if (rows.length!=10) throw badFen();
        int[] count = new int[15];
        int[] max = {0,1,2,2,2,2,2,5};
        for (int y=0; y<10; y++) {
            int x=0;
            for (char c : rows[y].toCharArray()) {
                if (c>='1' && c<='9') { x += c-'0'; continue; }
                char ch=Character.toUpperCase(c);
                int type=LETTERS.indexOf(ch=='H' ? 'N' : ch=='E' ? 'B' : ch);
                if (type<=0 || x>=9 || c>127) throw badFen();
                int s=Character.isUpperCase(c) ? RED : BLACK;
                if (++count[s*type+7] > max[type]) throw badFen();
                if ((type==K || type==A) && !palace(x,y,s)) throw badFen();
                if (type==B && crossed(y,s)) throw badFen();
                int sq=y*9+x++;
                if (type==K) {
                    if (s==RED) b.redKing=sq; else b.blackKing=sq;
                }
                b.cells[sq]=type*s;
            }
            if (x!=9) throw badFen();
        }
        if (count[8]!=1 || count[6]!=1) throw badFen();
        return b;
    }
    private static IllegalArgumentException badFen() {
        return new IllegalArgumentException("FEN 局面无效，请检查十行九列、双方将帅、行棋方和计数");
    }
    public String key() {
        StringBuilder out=new StringBuilder(80);
        for (int y=0; y<10; y++) {
            if (y>0) out.append('/');
            int skip=0;
            for (int x=0; x<9; x++) {
                int p=cells[y*9+x];
                if (p==0) { skip++; continue; }
                if (skip>0) { out.append(skip); skip=0; }
                char c=LETTERS.charAt(Math.abs(p));
                out.append(p>0 ? c : Character.toLowerCase(c));
            }
            if (skip>0) out.append(skip);
        }
        return out.append(side==RED ? " w" : " b").toString();
    }
    public String fen() { return key()+" - - "+quiet+" "+full; }

    /** Only rook, cannon, horse, pawn and the opposing general can reach the palace. */
    public boolean checked(int s) {
        int k=king(s), x=k%9, y=k/9;
        for (int d=0; d<4; d++) {
            boolean screen=false;
            for (int i : RAYS[k][d]) {
                int p=cells[i];
                if (p==0) continue;
                if (screen) {
                    if (p==-s*C) return true;
                    break;
                }
                if (p==-s*R || (d<2 && p==-s*K)) return true;
                screen=true;
            }
        }
        int[] enemies=REVERSE_KNIGHTS[k];
        for (int i=0; i<enemies.length; i+=2)
            if (cells[enemies[i]]==-s*N && cells[enemies[i+1]]==0) return true;
        int forward=k-9*s;
        return (forward>=0 && forward<90 && cells[forward]==-s*P)
                || (crossed(y,-s) && ((x>0 && cells[k-1]==-s*P) || (x<8 && cells[k+1]==-s*P)));
    }
    public boolean checked() { return checked(side); }

    /** Fast make/unmake for search. Only the owning game advances the two FEN counters. */
    public int push(int m) {
        int from=Move.from(m), to=Move.to(m), taken=cells[to], p=cells[from];
        cells[to]=p; cells[from]=0;
        if (p==K) redKing=to;
        if (p==-K) blackKing=to;
        side=-side;
        return taken;
    }
    public void pop(int m,int taken) {
        int from=Move.from(m), to=Move.to(m), p=cells[to];
        cells[from]=p; cells[to]=taken;
        if (p==K) redKing=from;
        if (p==-K) blackKing=from;
        side=-side;
    }
    public void play(int m) {
        if (!legal(m)) throw new IllegalArgumentException("该着法不合法");
        advance(m);
    }
    public void advance(int m) {
        int captured=push(m);
        quiet=captured==0 ? quiet+1 : 0;
        if (side==RED) full++;
    }

    public int generate(int[] out) { return generate(out,false); }
    public int generate(int[] out, boolean capturesOnly) {
        int n=0;
        for (int src=0; src<90; src++) {
            int p=side*cells[src];
            if (p<=0) continue;
            int x=src%9,y=src/9;
            switch(p) {
                case K,A -> {
                    for (int[] d : p==K ? ORTH : DIAG) {
                        int a=x+d[0], b=y+d[1];
                        if (palace(a,b,side)) n=add(out,n,src,b*9+a,capturesOnly);
                    }
                }
                case B -> {
                    for (int[] d : DIAG) {
                        int a=x+2*d[0], b=y+2*d[1];
                        if (inside(a,b) && !crossed(b,side) && cells[src+9*d[1]+d[0]]==0)
                            n=add(out,n,src,b*9+a,capturesOnly);
                    }
                }
                case N -> {
                    int[] targets=KNIGHTS[src];
                    for (int i=0; i<targets.length; i+=2)
                        if (cells[targets[i+1]]==0) n=add(out,n,src,targets[i],capturesOnly);
                }
                case R,C -> {
                    for (int[] ray:RAYS[src]) {
                        boolean screen=false;
                        for (int dst:ray) {
                            if (cells[dst]==0) {
                                if (!screen && !capturesOnly) n=add(out,n,src,dst,false);
                            } else if (p==C && !screen) {
                                screen=true;
                            } else {
                                n=add(out,n,src,dst,capturesOnly);
                                break;
                            }
                        }
                    }
                }
                case P -> {
                    if (inside(x,y-side)) n=add(out,n,src,src-side*9,capturesOnly);
                    if (crossed(y,side)) {
                        if (x>0) n=add(out,n,src,src-1,capturesOnly);
                        if (x<8) n=add(out,n,src,src+1,capturesOnly);
                    }
                }
                default -> throw new IllegalStateException("未知棋子");
            }
        }
        return n;
    }
    private int add(int[] out, int n, int from, int to, boolean capturesOnly) {
        int target=cells[to]*side;
        if (target>0 || target==-K || (capturesOnly && target==0)) return n;
        int m=Move.of(from,to), taken=push(m);
        if (!checked(-side)) out[n++]=m;
        pop(m,taken);
        return n;
    }
    public boolean legal(int m) {
        int[] buf=new int[CAPACITY];
        int len=generate(buf);
        for (int i=0;i<len;i++) if (buf[i]==m) return true;
        return false;
    }
    public List<String> moves() {
        int[] buf=new int[CAPACITY];
        int len=generate(buf);
        List<String> out=new ArrayList<>(len);
        for (int i=0; i<len; i++) out.add(Move.text(buf[i]));
        return out;
    }
    public boolean insufficient() {
        for (int p : cells) if (Math.abs(p)>=N) return false;
        return true;
    }
}
