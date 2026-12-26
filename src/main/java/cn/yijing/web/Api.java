package cn.yijing.web;

import cn.yijing.ai.*;
import cn.yijing.chess.*;
import cn.yijing.model.*;
import cn.yijing.play.*;
import cn.yijing.store.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api")
public class Api {
    private final Tables tables;
    private final Accounts accounts;
    private final Archive archive;
    private final DeliveryService delivery;
    private final Platform platform;
    private final HttpServletRequest request;
    public Api(Tables tables,Accounts accounts,Archive archive,DeliveryService delivery,
               Platform platform,HttpServletRequest request) {
        this.tables=tables; this.accounts=accounts; this.archive=archive; this.delivery=delivery;
        this.platform=platform; this.request=request;
    }
    private String token() {
        var auth=request.getHeader("Authorization");
        return auth!=null && auth.startsWith("Bearer ") ? auth.substring(7) : null;
    }
    private Player me() { return accounts.require(token()); }
    public record Credentials(String name,String password) {}
    public record Command(String type,String move,Integer seq) {}
    public record Pause(boolean paused) {}
    public record Line(String moves) {}
    public record Query(String fen,String move,Engine.Level level,Long budgetMs) {}

    @PostMapping("/guest") public Accounts.Login guest() { return accounts.guest(); }
    @PostMapping("/register") public Accounts.Login register(@RequestBody Credentials c) {
        return accounts.register(c.name(),c.password());
    }
    @PostMapping("/login") public Accounts.Login login(@RequestBody Credentials c) {
        return accounts.login(c.name(),c.password());
    }
    @PostMapping("/logout") public Map<String,Boolean> logout() {
        accounts.logout(token()); return Map.of("ok",true);
    }
    @GetMapping("/me") public Player profile() { return me(); }

    @PostMapping("/games") public Desk.View open(@RequestBody Tables.Options options) {
        Player p=me(); return tables.open(options,p).view(p);
    }
    @GetMapping("/games/{id}") public Desk.View state(@PathVariable String id) {
        Player p=me(); return tables.owned(id,p).view(p);
    }
    @PostMapping("/games/{id}") public Desk.View act(@PathVariable String id,@RequestBody Command command) {
        Player p=me(); Desk desk=tables.owned(id,p);
        if ("MOVE".equals(command.type())) desk.move(p,command.move(),command.seq()==null ? 0 : command.seq());
        else if (command.type()!=null) desk.action(p,command.type());
        else throw Problem.bad("BAD_TYPE","请填写操作类型");
        return desk.view(p);
    }
    @GetMapping("/mates") public List<MateLessons.Example> mates() { return MateLessons.ALL; }
    @GetMapping("/checks") public List<MateLessons.Check> checks() { return MateLessons.CHECKS; }
    @PostMapping("/line") public List<Game.Ply> line(@RequestBody Line line) {
        if (line.moves()==null || line.moves().length()>600) throw Problem.bad("BAD_LINE","开局着法过长");
        Game game=new Game(Board.START);
        for (String m:line.moves().strip().split("\\s+")) {
            if (game.result()!=null) throw Problem.bad("BAD_LINE","终局后不能继续落子");
            game.play(m,0);
        }
        return game.history();
    }
    @PostMapping("/rules") public Map<String,Object> rules(@RequestBody Query q) {
        Game g=new Game(q.fen());
        Map<String,Object> data=new LinkedHashMap<>();
        data.put("fen",g.initial()); data.put("legal",g.board().moves());
        data.put("check",g.board().checked()); data.put("result",g.result()); data.put("side",g.board().side());
        return data;
    }
    @PostMapping("/engine") public Engine.Choice compute(@RequestBody Query q) {
        return Engine.choose(playable(q.fen()),q.level()==null ? Engine.Level.HARD : q.level(),
                q.budgetMs()==null ? 900L : Math.max(0,q.budgetMs()));
    }
    @PostMapping("/review") public Reviewer.Review evaluate(@RequestBody Query q) {
        return Reviewer.review(playable(q.fen()),q.move());
    }
    private Board playable(String fen) {
        Game game=new Game(fen);
        if (game.result()!=null) throw Problem.bad("FINISHED_FEN","此局面已经结束");
        return game.board();
    }
    @GetMapping("/history") public List<Archive.Item> history() { return archive.list(me()); }
    @GetMapping("/history/{id}") public RecordData game(@PathVariable String id) { return archive.find(id,me()); }
    @GetMapping("/rankings") public Platform.Ranking ranking() { return delivery.ranking(me()); }
    @GetMapping("/sync") public Archive.Status sync() { return archive.status(me(),delivery.local()); }
    @PostMapping("/sync") public Archive.Status pause(@RequestBody Pause pause) {
        Player p=me(); archive.pause(p,pause.paused()); return archive.status(p,delivery.local());
    }
    @GetMapping("/platform/games/{id}") public RecordData received(@PathVariable String id) {
        Player p=me(); var d=platform.received(id);
        if (!d.participant(p.id())) throw Problem.denied();
        return d;
    }
    @PostMapping("/platform/games") public Platform.Receipt submit(@RequestBody RecordData data) {
        Player p=me();
        Platform.verify(data);
        if (!archive.find(data.id(),p).equals(data)) throw new Problem(422,"REPLAY_INVALID","记录与裁判存档不一致");
        return platform.accept(data);
    }
    @GetMapping("/platform/rankings") public Platform.Ranking reference() { return platform.ranking(me()); }
}
