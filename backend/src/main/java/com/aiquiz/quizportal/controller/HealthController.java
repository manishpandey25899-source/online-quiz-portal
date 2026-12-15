package com.aiquiz.quizportal.controller;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class HealthController {

    @Autowired(required = false)
    private JdbcTemplate jdbcTemplate;

    @GetMapping("/api/health")
    public ResponseEntity<Map<String, Object>> health() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("service", "quizportal");

        if (jdbcTemplate != null) {
            try {
                Integer res = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
                status.put("status", (res != null && res == 1) ? "UP" : "DEGRADED");
                status.put("database", "UP");
                return ResponseEntity.ok(status);
            } catch (Exception ex) {
                status.put("status", "DEGRADED");
                status.put("database", "DOWN");
                return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(status);
            }
        }

        status.put("status", "UP");
        return ResponseEntity.ok(status);
    }
}
