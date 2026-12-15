package com.aiquiz.quizportal.controller;

import com.aiquiz.quizportal.config.UserPrincipal;
import com.aiquiz.quizportal.dto.QuizSubmissionRequest;
import com.aiquiz.quizportal.service.DailyChallengeService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/daily-challenge")
public class DailyChallengeController {

    @Autowired
    private DailyChallengeService dailyChallengeService;

    @GetMapping("/today")
    public ResponseEntity<?> getTodayChallenge(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required"));
        }

        Map<String, Object> challenge = dailyChallengeService.getTodayChallenge(principal.getId());
        return ResponseEntity.ok(challenge);
    }

    @PostMapping("/submit")
    public ResponseEntity<?> submitDailyChallenge(
            @RequestBody QuizSubmissionRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {

        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required"));
        }

        if (request == null || request.getAnswers() == null || request.getAnswers().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Submitted answers are required for server-side evaluation."
            ));
        }

        try {
            Map<String, Object> result = dailyChallengeService.submitDailyChallengeAnswers(
                    principal.getId(), request.getAnswers()
            );
            return ResponseEntity.ok(result);
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/streak")
    public ResponseEntity<?> getStreak(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required"));
        }

        Map<String, Object> streak = dailyChallengeService.getStreakInfo(principal.getId());
        return ResponseEntity.ok(streak);
    }
}
