package com.aiquiz.quizportal.controller;

import com.aiquiz.quizportal.config.UserPrincipal;
import com.aiquiz.quizportal.entity.Category;
import com.aiquiz.quizportal.entity.QuizAttempt;
import com.aiquiz.quizportal.entity.User;
import com.aiquiz.quizportal.repository.CategoryRepository;
import com.aiquiz.quizportal.repository.QuestionRepository;
import com.aiquiz.quizportal.repository.QuizAttemptRepository;
import com.aiquiz.quizportal.repository.UserRepository;
import com.aiquiz.quizportal.service.AiAnalysisService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private QuestionRepository questionRepository;

    @Autowired
    private QuizAttemptRepository quizAttemptRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private AiAnalysisService aiAnalysisService;

    private ResponseEntity<?> checkAdmin(UserPrincipal principal) {
        if (principal == null) {
            return ResponseEntity
                    .status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Authentication required."));
        }
        if (principal.getRole() != null && principal.getRole().equalsIgnoreCase("admin")) {
            return null;
        }
        return ResponseEntity
                .status(HttpStatus.FORBIDDEN)
                .body(Map.of("message", "Access Denied. Admin only."));
    }

    // ==========================================
    // ADMIN STATISTICS
    // ==========================================

    @GetMapping("/stats")
    public ResponseEntity<?> getStats(
            @RequestParam(required = false) Integer userId,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        ResponseEntity<?> accessCheck = checkAdmin(principal);
        if (accessCheck != null) return accessCheck;

        List<QuizAttempt> allAttempts = quizAttemptRepository.findAll();
        long totalScore = allAttempts.stream().mapToLong(a -> a.getScore() != null ? a.getScore() : 0).sum();
        long totalQuestions = allAttempts.stream().mapToLong(a -> a.getTotalQuestions() != null ? a.getTotalQuestions() : 0).sum();
        double avgPct = totalQuestions > 0 ? Math.round(((double) totalScore * 1000.0) / totalQuestions) / 10.0 : 0.0;

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("users", userRepository.count());
        stats.put("questions", questionRepository.count());
        stats.put("attempts", (long) allAttempts.size());
        stats.put("categories", categoryRepository.count());
        stats.put("averagePercentage", avgPct);
        stats.put("aiConfigured", aiAnalysisService.isGeminiConfigured());

        return ResponseEntity.ok(stats);
    }

    // ==========================================
    // GET ALL USERS - ADMIN ONLY
    // ==========================================

    @GetMapping("/users")
    public ResponseEntity<?> getAllUsers(
            @RequestParam(required = false) Integer userId,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        ResponseEntity<?> accessCheck = checkAdmin(principal);
        if (accessCheck != null) return accessCheck;

        List<User> users = userRepository.findAll();
        List<Map<String, Object>> userList = new ArrayList<>();

        for (User user : users) {
            Map<String, Object> userData = new LinkedHashMap<>();
            userData.put("id", user.getId());
            userData.put("name", user.getName());
            userData.put("email", user.getEmail());
            userData.put("role", user.getRole());
            userData.put("enabled", !Boolean.FALSE.equals(user.getEnabled()));
            userData.put("createdAt", user.getCreatedAt());
            userList.add(userData);
        }

        return ResponseEntity.ok(userList);
    }

    // ==========================================
    // UPDATE USER ROLE - ADMIN ONLY
    // ==========================================

    @PutMapping("/users/{id}/role")
    public ResponseEntity<?> updateUserRole(
            @PathVariable Integer id,
            @RequestParam(required = false) Integer userId,
            @RequestParam String role,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        ResponseEntity<?> accessCheck = checkAdmin(principal);
        if (accessCheck != null) return accessCheck;

        if (id.equals(principal.getId())) {
            return ResponseEntity
                    .badRequest()
                    .body(Map.of("message", "You cannot change your own admin role."));
        }

        if (!role.equalsIgnoreCase("admin") && !role.equalsIgnoreCase("student")) {
            return ResponseEntity
                    .badRequest()
                    .body(Map.of("message", "Role must be admin or student."));
        }

        Optional<User> userOptional = userRepository.findById(id);
        if (userOptional.isEmpty()) {
            return ResponseEntity
                    .status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "User Not Found"));
        }

        User user = userOptional.get();
        user.setRole(role.toLowerCase());
        User updatedUser = userRepository.save(user);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("id", updatedUser.getId());
        response.put("name", updatedUser.getName());
        response.put("email", updatedUser.getEmail());
        response.put("role", updatedUser.getRole());
        response.put("enabled", !Boolean.FALSE.equals(updatedUser.getEnabled()));
        response.put("createdAt", updatedUser.getCreatedAt());

        return ResponseEntity.ok(response);
    }

    // ==========================================
    // ENABLE / DISABLE USER ACCOUNT - ADMIN ONLY
    // ==========================================

    @PutMapping("/users/{id}/status")
    public ResponseEntity<?> updateUserStatus(
            @PathVariable Integer id,
            @RequestParam boolean enabled,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        ResponseEntity<?> accessCheck = checkAdmin(principal);
        if (accessCheck != null) return accessCheck;

        if (id.equals(principal.getId()) && !enabled) {
            return ResponseEntity
                    .badRequest()
                    .body(Map.of("message", "You cannot disable your own active admin account."));
        }

        Optional<User> userOptional = userRepository.findById(id);
        if (userOptional.isEmpty()) {
            return ResponseEntity
                    .status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "User Not Found"));
        }

        User user = userOptional.get();
        user.setEnabled(enabled);
        User updatedUser = userRepository.save(user);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("id", updatedUser.getId());
        response.put("name", updatedUser.getName());
        response.put("email", updatedUser.getEmail());
        response.put("role", updatedUser.getRole());
        response.put("enabled", !Boolean.FALSE.equals(updatedUser.getEnabled()));
        response.put("createdAt", updatedUser.getCreatedAt());

        return ResponseEntity.ok(response);
    }

    // ==========================================
    // AI QUESTION GENERATOR (DRAFT ONLY) - ADMIN ONLY
    // ==========================================

    @PostMapping("/ai/generate-questions")
    public ResponseEntity<?> generateQuestionsDraft(
            @RequestBody Map<String, Object> body,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        ResponseEntity<?> accessCheck = checkAdmin(principal);
        if (accessCheck != null) return accessCheck;

        Integer categoryId = null;
        if (body != null && body.get("categoryId") != null) {
            try {
                categoryId = Integer.parseInt(body.get("categoryId").toString());
            } catch (NumberFormatException ignored) {}
        }

        String categoryName = "Computer Science";
        if (categoryId != null) {
            Optional<Category> catOpt = categoryRepository.findById(categoryId);
            if (catOpt.isPresent()) {
                categoryName = catOpt.get().getCategoryName();
            }
        }

        String topic = body != null && body.get("topic") != null ? body.get("topic").toString() : categoryName;
        String difficulty = body != null && body.get("difficulty") != null ? body.get("difficulty").toString() : "Intermediate";
        int count = 5;
        if (body != null && body.get("count") != null) {
            try {
                count = Integer.parseInt(body.get("count").toString());
            } catch (NumberFormatException ignored) {}
        }

        Map<String, Object> generated = aiAnalysisService.generateQuestionsWithAi(categoryName, topic, difficulty, count);
        return ResponseEntity.ok(generated);
    }
}
