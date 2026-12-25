package cn.yijing.store;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.nio.file.*;
import java.sql.*;

/** Short, serialized SQLite transactions. No search, HTTP request or callback runs under this lock. */
@Component
public final class Database {
    private final String url;
    public Database(@Value("${YIJING_DATA:./data}") String folder) throws Exception {
        Path path=Files.createDirectories(Path.of(folder).toAbsolutePath());
        url="jdbc:sqlite:"+path.resolve("yijing.sqlite");
        try (Connection c=connect(); Statement s=c.createStatement()) {
            s.execute("PRAGMA journal_mode=WAL");
            s.executeUpdate("""
                CREATE TABLE IF NOT EXISTS players(
                    id TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, kind TEXT NOT NULL,
                    salt BLOB, password_hash BLOB, paused INTEGER NOT NULL DEFAULT 0)
                """);
            s.executeUpdate("CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, player TEXT NOT NULL, expires INTEGER NOT NULL)");
            s.executeUpdate("""
                CREATE TABLE IF NOT EXISTS archive(
                    id TEXT PRIMARY KEY, red TEXT, black TEXT, ended INTEGER NOT NULL,
                    payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'QUEUED',
                    retries INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, error TEXT)
                """);
            s.executeUpdate("CREATE INDEX IF NOT EXISTS delivery ON archive(state,next_at)");
            s.executeUpdate("CREATE TABLE IF NOT EXISTS received(id TEXT PRIMARY KEY, payload TEXT NOT NULL, received_at INTEGER NOT NULL)");
            s.executeUpdate("""
                CREATE TABLE IF NOT EXISTS standings(
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, wins INTEGER NOT NULL DEFAULT 0,
                    losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0)
                """);
        }
    }
    private Connection connect() throws SQLException {
        Connection c=DriverManager.getConnection(url);
        try (Statement s=c.createStatement()) { s.execute("PRAGMA busy_timeout=5000"); }
        return c;
    }
    @FunctionalInterface public interface Work<T> { T run(Connection c) throws Exception; }
    public synchronized <T> T transaction(Work<T> work) {
        try (Connection c=connect()) {
            c.setAutoCommit(false);
            try {
                T result=work.run(c); c.commit(); return result;
            } catch (Exception e) {
                c.rollback(); throw e;
            }
        } catch (RuntimeException e) { throw e; }
        catch (Exception e) { throw new IllegalStateException("无法完成本地数据库操作",e); }
    }
    public static PreparedStatement query(Connection c,String sql,Object... args) throws SQLException {
        PreparedStatement s=c.prepareStatement(sql);
        for (int i=0;i<args.length;i++) s.setObject(i+1,args[i]);
        return s;
    }
    public static int update(Connection c,String sql,Object... args) throws SQLException {
        try (var s=query(c,sql,args)) { return s.executeUpdate(); }
    }
}
