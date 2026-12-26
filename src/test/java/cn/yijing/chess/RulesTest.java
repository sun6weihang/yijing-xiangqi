package cn.yijing.chess;

import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import static org.junit.jupiter.api.Assertions.*;
import static cn.yijing.chess.Board.*;

class RulesTest {
    @Test void checksHaveRepliesAndMatesDoNot() {
        assertEquals(6, MateLessons.CHECKS.size());
        for (var lesson : MateLessons.CHECKS) {
            var sample = lesson.game();
            Game game = new Game(sample.initialFen());
            assertFalse(game.board().checked());
            assertTrue(game.play(sample.steps().get(0).move(), 0).check(), lesson.name());
            assertEquals(sample.fen(), game.board().fen());
            assertNull(game.result(), lesson.name());
            assertFalse(game.board().moves().isEmpty(), lesson.name());
        }
        assertEquals(10, MateLessons.ALL.size());
        for (var mate : MateLessons.ALL) {
            assertEquals("MATE", mate.result().reason());
            assertTrue(Board.parse(mate.fen()).moves().isEmpty());
        }
    }

    @ParameterizedTest(name="{0}")
    @CsvFileSource(resources="/positions.txt", delimiter='|', emptyValue="")
    void exactSet(String id,String fen,String expected) {
        Board b=Board.parse(fen);
        var codes=b.moves();
        assertEquals(expected==null ? "" : expected,String.join(" ",codes.stream().sorted().toList()));
        assertEquals(codes.size(),codes.stream().distinct().count());
        assertEquals(fen,b.fen());
        for (String c:codes) {
            int m=Move.parse(c);
            int taken=b.push(m);
            assertFalse(b.checked(-b.side()),c);
            b.pop(m,taken);
            assertEquals(fen,b.fen());
        }
    }

    private long count(Board b,int depth,int[][] buffers) {
        int[] moves=buffers[depth];
        int n=b.generate(moves);
        if (depth==1) return n;
        long total=0;
        for(int i=0;i<n;i++) {
            int m=moves[i], captured=b.push(m);
            total+=count(b,depth-1,buffers);
            b.pop(m,captured);
        }
        return total;
    }
    @Test void startPerft() {
        Board board=Board.parse(START);
        int[][] buffers=new int[5][CAPACITY];
        long[] counts={0,44,1920,79666,3290240};
        for (int d=1;d<=4;d++) assertEquals(counts[d],count(board,d,buffers));
        assertEquals(START,board.fen());
    }
    @Test void notationAndHistory() {
        Game g=new Game(START,false);
        assertEquals("炮二平五",g.play("h2e2",23).notation());
        assertEquals("马８进７",g.play("h9g7",37).notation());
        assertEquals("马二进三",g.play("h0g2",0).notation());
        assertEquals("车９平８",g.play("i9h9",0).notation());
        var fifth=g.play("i0h0",32);
        g.play("b9c7",12);
        assertEquals(fifth.fen(),g.at(5));
        g.rewind(5);
        assertEquals(fifth.fen(),g.board().fen());
        g.rewind(0);
        assertEquals(START,g.board().fen());
    }
    @Test void noMutationOnIllegalMoves() {
        Game g=new Game(START);
        for (int n=0;n<10;n++) assertThrows(IllegalArgumentException.class,()->g.play("b0b4",100));
        assertEquals(START,g.board().fen());
        assertTrue(g.history().isEmpty());
    }
    @Test void noMovesMeansLossEvenWithoutCheck() {
        assertEquals(new Game.Result(RED,"MATE"), new Game("4k4/3RR4/9/9/9/9/9/9/9/5K3 b").result());
        assertEquals(new Game.Result(RED,"STALEMATE"),new Game("4k4/3R1R3/9/9/9/9/9/9/9/3K5 b").result());
    }
    @Test void perpetualCheckLoses() {
        Game g=new Game("4k4/9/3R5/9/9/9/9/9/9/5K3 w");
        for (int i=0;i<2;i++) for (String m:"d7e7 e9d9 e7d7 d9e9".split(" ")) g.play(m,1);
        assertNull(g.result(),"Two full cycles cannot be adjudicated as three");
        for (String m:"d7e7 e9d9 e7d7 d9e9".split(" ")) g.play(m,1);
        assertEquals(new Game.Result(BLACK,"PERPETUAL"),g.result());
    }
    @Test void practicePositionDrawsImmediately() {
        Game g=new Game(START,false);
        for (int i=0;i<2;i++) for (String m:"b0c2 b9c7 c2b0 c7b9".split(" ")) g.play(m,0);
        assertEquals(new Game.Result(0,"REPETITION"),g.result());
    }
    @Test void competitionRepeatAtTwentyFiveMovesRequiresRedToChange() {
        Game g=new Game(START);
        String[] circle="b0c2 b9c7 c2b0 c7b9".split(" ");
        for(int i=0;i<3;i++) for(String move:circle) g.play(move,0);
        assertNull(g.result());
        assertEquals(RED,g.ruling().responsible());
        assertEquals("EARLY_REPEAT",g.ruling().reason());
        g.play("a3a4",0);
        assertNull(g.result());
        assertNull(g.ruling());
    }
    @Test void permittedRepetitionSettlesWhenPlayersKeepRepeating() {
        String fen=START.replace("0 1","0 26");
        Game g=new Game(fen);
        String[] circle="b0c2 b9c7 c2b0 c7b9".split(" ");
        for(int i=0;i<3;i++) for(String move:circle) g.play(move,0);
        assertNull(g.result());
        assertEquals(0,g.ruling().responsible());
        for(int i=0;i<4;i++) g.play(circle[i],0);
        assertEquals(new Game.Result(0,"REPETITION"),g.result());
    }
    @Test void repeatedRookChaseMustChange() {
        String fen="4k4/9/9/9/R3n4/9/9/9/9/4K4 w - - 0 26";
        Game g=new Game(fen);
        String[] circle="a5b5 e9d9 b5a5 d9e9".split(" ");
        for(int i=0;i<3;i++) for(String move:circle) g.play(move,0);
        assertNull(g.result());
        assertEquals(RED,g.ruling().responsible());
        assertEquals("CHASE",g.ruling().reason());
        g.play(circle[0],0);
        g.play(circle[1],0);
        g.play(circle[2],0);
        assertEquals(new Game.Result(BLACK,"CHASE"),g.result());
    }
    @Test void protectedHorseIsNotUndefendedAfterHypotheticalCapture() {
        var g=new Game("4k4/9/9/9/R3n3r/9/9/9/9/4K4 w - - 0 26");
        for(int i=0;i<3;i++) for(String m:"a5b5 e9d9 b5a5 d9e9".split(" ")) g.play(m,0);
        assertEquals(0,g.ruling().responsible());
        assertEquals("REPETITION",g.ruling().reason());
    }
    @Test void aChasedPieceCanChangeSquares() {
        var g=new Game("3k5/9/9/R8/4n4/9/9/9/9/5K3 w - - 0 26");
        for(int i=0;i<3;i++) for(String m:"a6a5 e5c6 a5a6 c6e5".split(" ")) g.play(m,0);
        assertEquals(RED,g.ruling().responsible());
        assertEquals("CHASE",g.ruling().reason());
    }
    @Test void revertingAChangeRestoresTheRuling() {
        var g=new Game(START);
        for(int i=0;i<3;i++) for(String m:"b0c2 b9c7 c2b0 c7b9".split(" ")) g.play(m,0);
        var ruling=g.ruling();
        g.play("a3a4",0);
        assertNull(g.ruling());
        g.rewind(12);
        assertEquals(ruling,g.ruling());
        for(String m:"b0c2 b9c7 c2b0".split(" ")) g.play(m,0);
        assertEquals(new Game.Result(BLACK,"EARLY_REPEAT"),g.result());
    }
    @Test void earlyAgreedDrawIsRejectedOnlyInCompetitionMode() {
        Game competition=new Game(START);
        assertThrows(IllegalArgumentException.class,()->competition.finish(0,"AGREED"));
        Game practice=new Game(START,false);
        practice.finish(0,"AGREED");
        assertEquals(new Game.Result(0,"AGREED"),practice.result());
    }
    @Test void naturalLimitAndCaptureReset() {
        Game g=new Game(START.replace("0 1","119 1"));
        g.play("a3a4",0);
        assertEquals(new Game.Result(0,"LIMIT"),g.result());
        Game other=new Game(START.replace("0 1","119 1"));
        other.play("h2h9",0);
        assertNull(other.result());
        assertEquals(0,other.board().quiet());
    }
    @Test void onlyDefenders() {
        assertEquals(new Game.Result(0,"MATERIAL"),new Game("3k5/9/9/9/9/9/9/4B4/9/4K4 w").result());
    }
    @Test void aliasesAndCounters() {
        assertEquals(START,Board.parse(START.replace("N","H").replace("B","E").replace(" w "," r ")).fen());
    }
    @ParameterizedTest @ValueSource(strings={"","9/9/9/9/9/9/9/9/9/9 w","3k5/9/9/9/9/9/9/9/9/2K6 w",
            "4k4/9/9/9/9/9/9/9/9/4K4 w","3k5/9/9/9/9/9/9/9/9/4K4 x","3k5/9/9/9/9/9/9/9/9/4K4 w - - -1 2"})
    void invalidFens(String fen) { assertThrows(IllegalArgumentException.class,()->new Game(fen)); }
    @Test void generalCannotBeExposed() {
        Board b=Board.parse("4k4/9/9/9/4N4/9/9/9/9/4K4 w");
        assertTrue(b.moves().stream().noneMatch(m->m.startsWith("e5")));
    }
    @Test void disambiguation() {
        Board b=Board.parse("3k5/9/9/9/R8/9/9/9/R8/4K4 w");
        assertEquals("前车平八",Notation.text(b,Move.parse("a5b5")));
        assertEquals("后车平八",Notation.text(b,Move.parse("a1b1")));
    }
}
