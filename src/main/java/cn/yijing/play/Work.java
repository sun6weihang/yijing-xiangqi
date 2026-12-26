package cn.yijing.play;

import cn.yijing.ai.*;
import cn.yijing.chess.Board;
import cn.yijing.model.RecordData;
import cn.yijing.store.Archive;
import org.springframework.beans.factory.annotation.*;
import org.springframework.stereotype.Component;
import java.util.List;
import java.util.concurrent.*;
import java.util.function.*;

/** All expensive calculations run on copies. Only a matching generation may apply the result. */
@Component
public class Work {
    final Executor computer,review;
    final boolean enabled;
    final BiConsumer<RecordData,Boolean> save;
    final LongSupplier now;
    @Autowired
    public Work(@Qualifier("computerPool") ExecutorService computer,
                @Qualifier("reviewPool") ExecutorService review, Archive archive,
                @Value("${YIJING_REVIEW_ENABLED:true}") boolean enabled) {
        this(computer,review,enabled,archive::save,System::currentTimeMillis);
    }
    Work(Executor computer,Executor review,boolean enabled,BiConsumer<RecordData,Boolean> save,LongSupplier now) {
        this.computer=computer; this.review=review; this.enabled=enabled; this.save=save; this.now=now;
    }
    void review(Board board,String move,Consumer<Reviewer.Review> receive) {
        if (!enabled) { receive.accept(null); return; }
        try {
            CompletableFuture.supplyAsync(()->Reviewer.review(board,move),review)
                    .orTimeout(2600,TimeUnit.MILLISECONDS)
                    .whenComplete((value,error)->receive.accept(error==null ? value : null));
        } catch (RejectedExecutionException full) { receive.accept(null); }
    }
    void think(Board board,Engine.Level level,long budget,List<String> prior,Consumer<String> receive) {
        // Even when the search queue is full, honor the same opening preferences.
        String fallback=Engine.choose(board,level,0).move();
        try {
            CompletableFuture.supplyAsync(()->Engine.choose(board,level,budget,prior).move(),computer)
                    .completeOnTimeout(fallback,Math.max(1,Math.min(940,budget)),TimeUnit.MILLISECONDS)
                    .whenComplete((value,error)->receive.accept(error==null ? value : fallback));
        } catch (RejectedExecutionException full) { receive.accept(fallback); }
    }
}
