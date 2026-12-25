package cn.yijing.store;

import cn.yijing.model.Player;
import cn.yijing.model.Problem;
import org.springframework.stereotype.Service;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import static cn.yijing.store.Database.*;

@Service
public final class Accounts {
    public record Login(Player player,String token) {}
    private record Credentials(Player player,byte[] salt,byte[] hash) {}
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final long LIFETIME=30L*24*60*60*1000;
    private final Database db;
    public Accounts(Database db) { this.db=db; }
    private static byte[] random(int length) {
        byte[] bytes=new byte[length]; RANDOM.nextBytes(bytes); return bytes;
    }
    private static byte[] derive(String password,byte[] salt) {
        var spec=new PBEKeySpec(password.toCharArray(),salt,600_000,256);
        try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); }
        catch (GeneralSecurityException e) { throw new IllegalStateException(e); }
        finally { spec.clearPassword(); }
    }
    private static String digest(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    public Login guest() {
        String id=UUID.randomUUID().toString();
        return create(new Player(id,"棋友"+id.substring(0,8),"GUEST"),null,null);
    }
    private static String validate(String name,String password) {
        name=name==null ? "" : name.strip();
        if (!name.matches("[\\p{IsHan}a-zA-Z0-9_]{2,16}")) throw Problem.bad("NAME","昵称需为 2 至 16 位汉字、字母、数字或下划线");
        if (password==null || password.length()<6 || password.length()>128) throw Problem.bad("PASSWORD","密码长度应为 6 至 128 位");
        return name;
    }
    public Login register(String name,String password) {
        String checked=validate(name,password);
        byte[] salt=random(16);
        return create(new Player(UUID.randomUUID().toString(),checked,"USER"),salt,derive(password,salt));
    }
    private Login create(Player p,byte[] salt,byte[] hash) {
        db.transaction(c->{
            if (update(c,"INSERT OR IGNORE INTO players(id,name,kind,salt,password_hash) VALUES(?,?,?,?,?)",
                    p.id(),p.name(),p.kind(),salt,hash)==0) throw new Problem(409,"NAME_TAKEN","此昵称已被使用");
            return null;
        });
        return issue(p);
    }
    public Login login(String name,String password) {
        String checked=validate(name,password);
        Credentials account=db.transaction(c->{
            try (var s=query(c,"SELECT * FROM players WHERE name=? AND kind='USER'",checked); var r=s.executeQuery()) {
                if (!r.next()) return null;
                return new Credentials(new Player(r.getString("id"),r.getString("name"),"USER"),
                        r.getBytes("salt"),r.getBytes("password_hash"));
            }
        });
        byte[] hash=derive(password,account==null ? new byte[16] : account.salt());
        if (account==null || !MessageDigest.isEqual(hash,account.hash()))
            throw new Problem(401,"BAD_LOGIN","昵称或密码不正确");
        return issue(account.player());
    }
    private Login issue(Player p) {
        String token=Base64.getUrlEncoder().withoutPadding().encodeToString(random(32));
        db.transaction(c->{
            update(c,"DELETE FROM sessions WHERE expires<=?",System.currentTimeMillis());
            update(c,"INSERT INTO sessions VALUES(?,?,?)",digest(token),p.id(),System.currentTimeMillis()+LIFETIME);
            return null;
        });
        return new Login(p,token);
    }
    public Player require(String token) {
        if (token==null || token.length()!=43) throw Problem.auth();
        return db.transaction(c->{
            try (var s=query(c,"SELECT p.id,p.name,p.kind FROM players p JOIN sessions s ON p.id=s.player WHERE s.token=? AND s.expires>?",digest(token),System.currentTimeMillis()); var r=s.executeQuery()) {
                if (!r.next()) throw Problem.auth();
                return new Player(r.getString(1),r.getString(2),r.getString(3));
            }
        });
    }
    public void logout(String token) {
        if (token!=null) db.transaction(c->update(c,"DELETE FROM sessions WHERE token=?",digest(token)));
    }
}
