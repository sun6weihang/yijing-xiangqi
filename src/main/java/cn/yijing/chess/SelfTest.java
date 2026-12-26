package cn.yijing.chess;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/** Reads name|FEN|space separated ICCS. Also callable without a web server or JUnit. */
public final class SelfTest {
    private SelfTest() {}
    public static void main(String[] args) throws IOException {
        run(args.length==1 ? new String[]{"selftest",args[0]} : args);
    }
    public static void run(String[] args) throws IOException {
        int count=0, errors=0;
        try (var in = args.length>1 ? Files.newBufferedReader(Path.of(args[1]),StandardCharsets.UTF_8)
                : new BufferedReader(new InputStreamReader(Objects.requireNonNull(
                        SelfTest.class.getResourceAsStream("/positions.txt")),StandardCharsets.UTF_8))) {
            String line;
            while ((line=in.readLine())!=null) {
                if (line.startsWith("\uFEFF")) line=line.substring(1);
                if (line.isBlank() || line.startsWith("#")) continue;
                String[] fields=line.split("\\|",-1);
                if (fields.length!=3) throw new IOException("Invalid row: "+line);
                Board b=Board.parse(fields[1]);
                var expected=new TreeSet<String>();
                if (!fields[2].isBlank()) expected.addAll(List.of(fields[2].trim().split("\\s+")));
                var actual=new TreeSet<>(b.moves());
                count++;
                if (!expected.equals(actual)) {
                    errors++;
                    var missing=new TreeSet<>(expected);
                    missing.removeAll(actual);
                    actual.removeAll(expected);
                    System.err.println(fields[0]+" FAIL missing="+missing+" extra="+actual);
                } else System.out.println(fields[0]+" OK ("+actual.size()+")");
            }
        }
        if (count==0 || errors>0) throw new IllegalStateException("Failed: "+errors+" / "+count);
        System.out.println("PASS "+count+" / "+count+" legal move sets");
    }
}
