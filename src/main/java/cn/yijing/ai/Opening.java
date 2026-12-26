package cn.yijing.ai;

import cn.yijing.chess.Board;
import cn.yijing.chess.Move;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** First-turn preferences for the computer only. All rules and reviews keep the full move set. */
final class Opening {
    private Opening() {}
    private static final Map<String,String> FIRST_MOVES=firstMoves();
    private static final Set<String> RED_DEVELOPMENT=Set.of(
            "b0c2","h0g2","b2e2","h2e2","c3c4","g3g4","c0e2","g0e2");
    private static final Set<String> BLACK_DEVELOPMENT=Set.of(
            "b9c7","h9g7","b7e7","h7e7","c6c5","g6g5","c9e7","g9e7");
    private static final Set<String> EARLY_CANNON_TRADES=Set.of("b2b9","h2h9","b7b0","h7h0");

    // Match the actual piece layout. Imported endgames also commonly start at move 1.
    private static Map<String,String> firstMoves() {
        Board start=Board.parse(Board.START);
        Map<String,String> positions=new HashMap<>();
        positions.put(start.key(),"");
        positions.put(start.forTurn(Board.BLACK).key(),"");
        for (String code:start.moves()) {
            Board after=start.copy();
            after.advance(Move.parse(code));
            positions.put(after.key(),code);
        }
        return Map.copyOf(positions);
    }

    /** Keep only preferences that the rules engine has already found legal. */
    static int select(Board board,Engine.Level level,int[] legal,int count) {
        if (board.fullMove()!=1) return count;
        String first=FIRST_MOVES.get(board.key());
        if (first==null) return count;
        Set<String> preferred=switch (first) {
            // Either knight protects the central pawn against a central cannon.
            case "b2e2","h2e2" -> Set.of("b9c7","h9g7");
            // If the human took a horse, take the cannon back with the rook.
            case "b2b9" -> Set.of("a9b9");
            case "h2h9" -> Set.of("i9h9");
            default -> level!=Engine.Level.EASY ? null :
                    board.side()==Board.RED ? RED_DEVELOPMENT : BLACK_DEVELOPMENT;
        };
        int kept=0;
        for (int i=0;i<count;i++) {
            String code=Move.text(legal[i]);
            if (preferred!=null ? preferred.contains(code) : !EARLY_CANNON_TRADES.contains(code))
                legal[kept++]=legal[i];
        }
        return kept==0 ? count : kept;
    }
}
