package cn.yijing.chess;

import java.util.List;

/** Read-only examples. Use the same referee and notation as play, without creating a table or a record. */
public final class MateLessons {
    private MateLessons() {}
    public record Example(String initialFen, String fen, List<Game.Ply> steps, Game.Result result) {}

    private static Example lesson(String layout, String move) {
        Game game = new Game(layout + " w");
        game.play(move, 0);
        if (game.result() == null || !"MATE".equals(game.result().reason())) {
            throw new IllegalStateException("Example must end in checkmate: " + move);
        }
        return new Example(game.initial(), game.board().fen(), game.history(), game.result());
    }

    public static final List<Example> ALL = List.of(
        lesson("4k4/9/4N4/9/9/3C5/9/9/9/3K5", "d4e4"),     // 马后炮
        lesson("4k4/3R5/9/9/3C5/9/9/4C4/9/5K3", "d5e5"),    // 重炮
        lesson("4k4/3R2R2/9/9/9/9/9/9/9/5K3", "g8g9"),     // 双车错
        lesson("4k4/8R/5R3/1N7/9/9/9/9/9/3K5", "b6c8"),    // 卧槽马
        lesson("3ak4/8R/5R3/1N7/9/9/9/9/9/3K5", "b6d7"),   // 挂角马
        lesson("4k4/9/2N6/9/9/9/9/9/R8/3K5", "a1a9"),      // 钓鱼马
        lesson("4k4/4a4/4b4/9/R8/9/4C4/9/9/3K5", "a5a9"),  // 铁门栓
        lesson("3akn3/4a4/9/9/C8/9/9/9/9/3K5", "a5a9"),     // 闷宫
        lesson("5k3/9/9/9/8R/9/9/9/9/4K4", "i5f5"),         // 白脸将
        lesson("4k4/9/4NR3/4R4/9/9/9/9/9/3K5", "e7c8")     // 双将
    );
}
