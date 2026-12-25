package cn.yijing.web;

import cn.yijing.model.Problem;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestControllerAdvice
public class Errors {
    @ExceptionHandler(Problem.class)
    public ResponseEntity<?> known(Problem e) {
        return ResponseEntity.status(e.status).body(Map.of("code",e.code,"message",e.getMessage()));
    }
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> invalid(IllegalArgumentException e) {
        return known(Problem.bad("INVALID",e.getMessage()==null ? "参数无效" : e.getMessage()));
    }
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<?> format() {
        return known(Problem.bad("BAD_JSON","请检查请求字段或数据格式"));
    }
}
