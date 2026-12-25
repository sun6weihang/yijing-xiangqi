package cn.yijing;

import org.springframework.context.annotation.*;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

@Configuration
public class Threads {
    public static ExecutorService pool(String prefix,int workers,int size) {
        var ids=new AtomicInteger();
        return new ThreadPoolExecutor(workers,workers,0L,TimeUnit.SECONDS,new ArrayBlockingQueue<>(size),
                run->{ var t=new Thread(run,prefix+ids.incrementAndGet()); t.setDaemon(true); return t; },
                new ThreadPoolExecutor.AbortPolicy());
    }
    private static ThreadPoolTaskScheduler scheduler(String name) {
        var s=new ThreadPoolTaskScheduler();
        s.setPoolSize(1); s.setThreadNamePrefix(name); s.setRemoveOnCancelPolicy(true);
        return s;
    }
    @Bean public ThreadPoolTaskScheduler deliveryClock() { return scheduler("upload-"); }
    @Bean public ThreadPoolTaskScheduler taskScheduler() { return scheduler("referee-"); }
    @Bean(destroyMethod="shutdownNow") public ExecutorService computerPool() { return pool("computer-",2,24); }
    @Bean(destroyMethod="shutdownNow") public ExecutorService reviewPool() { return pool("review-",3,64); }
}
