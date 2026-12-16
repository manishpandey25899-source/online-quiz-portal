package com.aiquiz.quizportal.controller;

import com.aiquiz.quizportal.config.UserPrincipal;
import com.aiquiz.quizportal.dto.QuizAttemptDto;
import com.aiquiz.quizportal.dto.QuizSubmissionRequest;
import com.aiquiz.quizportal.dto.QuizSubmissionResponse;
import com.aiquiz.quizportal.entity.Category;
import com.aiquiz.quizportal.entity.Question;
import com.aiquiz.quizportal.entity.QuizAttempt;
import com.aiquiz.quizportal.entity.QuizAttemptAnswer;
import com.aiquiz.quizportal.entity.User;
import com.aiquiz.quizportal.repository.CategoryRepository;
import com.aiquiz.quizportal.repository.QuestionRepository;
import com.aiquiz.quizportal.repository.QuizAttemptAnswerRepository;
import com.aiquiz.quizportal.repository.QuizAttemptRepository;
import com.aiquiz.quizportal.repository.UserRepository;
import com.aiquiz.quizportal.service.AchievementService;
import com.aiquiz.quizportal.service.GradingHelper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/attempts")
public class QuizAttemptController {

    private static final Logger logger = LoggerFactory.getLogger(QuizAttemptController.class);

    @Autowired
    private QuizAttemptRepository quizAttemptRepository;

    @Autowired
    private QuizAttemptAnswerRepository quizAttemptAnswerRepository;

    @Autowired
    private QuestionRepository questionRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AchievementService achievementService;

    @Autowired(required = false)
    private TransactionTemplate transactionTemplate;

    // ==========================================
    // SERVER-SIDE GRADED QUIZ SUBMISSION
    // ==========================================

    @PostMapping({"/submit", "/save"})
    public ResponseEntity<?> submitAttempt(
            @RequestBody QuizSubmissionRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (principal == null) {
            return ResponseEntity
                    .status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Authentication required to submit quiz attempt"));
        }

        if (request == null || request.getAnswers() == null || request.getAnswers().isEmpty()) {
            return ResponseEntity
                    .badRequest()
                    .body(Map.of("message", "Submitted answers are required for server-side evaluation."));
        }

        List<Integer> questionIds = request.getAnswers().stream()
                .map(QuizSubmissionRequest.AnswerItem::getQuestionId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();

        if (questionIds.isEmpty()) {
            return ResponseEntity
                    .badRequest()
                    .body(Map.of("message", "Valid question IDs are required."));
        }

        Map<Integer, Question> questionMap = questionRepository.findAllById(questionIds).stream()
                .collect(Collectors.toMap(Question::getId, q -> q));

        if (questionMap.isEmpty()) {
            return ResponseEntity
                    .badRequest()
                    .body(Map.of("message", "No valid questions found for this submission."));
        }

        LocalDateTime startTime = request.getStartTime() != null ? request.getStartTime() : LocalDateTime.now();
        LocalDateTime endTime = request.getEndTime() != null ? request.getEndTime() : LocalDateTime.now();

        Integer timeTakenSeconds = request.getTimeTakenSeconds();
        if (timeTakenSeconds == null || timeTakenSeconds < 0) {
            long secs = Duration.between(startTime, endTime).getSeconds();
            timeTakenSeconds = (int) Math.max(0, secs);
        }

        int totalQuestions = 0;
        int attemptedCount = 0;
        int correctCount = 0;

        List<QuizAttemptAnswer> answerEntities = new ArrayList<>();
        List<QuizSubmissionResponse.AnswerReviewItem> reviewItems = new ArrayList<>();
        Set<Integer> seenQuestionIds = new HashSet<>();

        int order = 1;
        for (QuizSubmissionRequest.AnswerItem item : request.getAnswers()) {
            if (item.getQuestionId() == null || !seenQuestionIds.add(item.getQuestionId())) {
                continue;
            }
            Question q = questionMap.get(item.getQuestionId());
            if (q == null) {
                continue;
            }

            totalQuestions++;
            String selOpt = item.getSelectedOption() != null ? item.getSelectedOption().trim().toUpperCase() : "";
            String selText = item.getSelectedText() != null ? item.getSelectedText().trim() : "";
            if (selText.isEmpty() && !selOpt.isEmpty()) {
                selText = GradingHelper.getOptionText(q, selOpt);
            }

            boolean attempted = !selOpt.isEmpty() || !selText.isEmpty();
            if (attempted) {
                attemptedCount++;
            }

            GradingHelper.ResolvedAnswer resolved = GradingHelper.resolveCorrectAnswer(q);
            boolean isCorrect = GradingHelper.isAnswerCorrect(q, selOpt, selText);
            if (isCorrect) {
                correctCount++;
            }

            QuizAttemptAnswer ansEntity = new QuizAttemptAnswer();
            ansEntity.setQuestionId(q.getId());
            ansEntity.setQuestionOrder(order++);
            ansEntity.setSelectedOption(selOpt.isEmpty() ? null : truncate(selOpt, 10));
            ansEntity.setSelectedText(truncate(selText, 500));
            ansEntity.setCorrectAnswer(truncate(resolved.getCorrectAnswerText().isEmpty() ? resolved.getCorrectOption() : resolved.getCorrectAnswerText(), 500));
            ansEntity.setIsCorrect(isCorrect);
            answerEntities.add(ansEntity);

            QuizSubmissionResponse.AnswerReviewItem review = new QuizSubmissionResponse.AnswerReviewItem();
            review.setQuestionId(q.getId());
            review.setQuestionText(q.getQuestionText());
            review.setOptionA(q.getOptionA());
            review.setOptionB(q.getOptionB());
            review.setOptionC(q.getOptionC());
            review.setOptionD(q.getOptionD());
            review.setSelectedOption(selOpt.isEmpty() ? null : selOpt);
            review.setSelectedText(selText.isEmpty() ? null : selText);
            review.setCorrectOption(resolved.getCorrectOption());
            review.setCorrectAnswerText(resolved.getCorrectAnswerText());
            review.setCorrect(isCorrect);
            review.setStatus(!attempted ? "NOT_ATTEMPTED" : (isCorrect ? "CORRECT" : "WRONG"));
            review.setExplanation(q.getExplanation());
            reviewItems.add(review);
        }

        if (totalQuestions == 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "No valid questions were evaluated."));
        }

        QuizAttempt attempt = new QuizAttempt();
        attempt.setUserId(principal.getId());
        attempt.setCategoryId(request.getCategoryId());
        attempt.setScore(correctCount);
        attempt.setTotalQuestions(totalQuestions);
        attempt.setStartTime(startTime);
        attempt.setEndTime(endTime);
        String normalizedMode = request.getMode() != null && !request.getMode().isBlank()
                ? truncate(request.getMode().trim().toUpperCase(), 30)
                : "STANDARD";
        attempt.setMode(normalizedMode);
        attempt.setTimeTakenSeconds(timeTakenSeconds);

        QuizAttempt savedAttempt;
        if (transactionTemplate != null) {
            savedAttempt = transactionTemplate.execute(status -> {
                QuizAttempt saved = quizAttemptRepository.save(attempt);
                for (QuizAttemptAnswer ans : answerEntities) {
                    ans.setAttemptId(saved.getId());
                }
                quizAttemptAnswerRepository.saveAll(answerEntities);
                return saved;
            });
        } else {
            savedAttempt = quizAttemptRepository.save(attempt);
            for (QuizAttemptAnswer ans : answerEntities) {
                ans.setAttemptId(savedAttempt.getId());
            }
            quizAttemptAnswerRepository.saveAll(answerEntities);
        }

        if (savedAttempt == null) {
            throw new IllegalStateException("Quiz attempt could not be persisted.");
        }

        try {
            achievementService.evaluateAndUnlock(principal.getId());
        } catch (Exception ex) {
            logger.warn("Non-fatal achievement evaluation error for user {}: {}", principal.getId(), ex.getMessage());
        }

        String categoryName = resolveCategoryName(savedAttempt.getCategoryId(), savedAttempt.getMode());

        QuizSubmissionResponse resp = new QuizSubmissionResponse();
        resp.setAttemptId(savedAttempt.getId());
        resp.setId(savedAttempt.getId());
        resp.setUserId(savedAttempt.getUserId());
        resp.setCategoryId(savedAttempt.getCategoryId());
        resp.setCategoryName(categoryName);
        resp.setMode(savedAttempt.getMode());
        resp.setScore(correctCount);
        resp.setTotalQuestions(totalQuestions);
        resp.setAttemptedCount(attemptedCount);
        resp.setCorrectCount(correctCount);
        resp.setWrongCount(attemptedCount - correctCount);
        resp.setUnansweredCount(totalQuestions - attemptedCount);
        resp.setPercentage(Math.round(((double) correctCount * 1000.0) / totalQuestions) / 10.0);
        resp.setTimeTakenSeconds(timeTakenSeconds);
        resp.setStartTime(savedAttempt.getStartTime());
        resp.setEndTime(savedAttempt.getEndTime());
        resp.setReviewItems(reviewItems);

        return ResponseEntity.ok(resp);
    }

    // ==========================================
    // GET USER'S OWN QUIZ HISTORY (ENRICHED DTO)
    // ==========================================

    @GetMapping("/user/{userId}")
    public ResponseEntity<?> getUserAttempts(
            @PathVariable Integer userId,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required"));
        }

        boolean isAdmin = isAdmin(principal);
        if (!isAdmin && !principal.getId().equals(userId)) {
            return ResponseEntity
                    .status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Access Denied: You can only view your own quiz history"));
        }

        List<QuizAttempt> attempts = quizAttemptRepository.findByUserIdOrderByIdDesc(userId);
        return ResponseEntity.ok(toEnrichedDtoList(attempts, false));
    }

    // ==========================================
    // GET DETAILED REVIEW FOR A PAST ATTEMPT
    // ==========================================

    @GetMapping("/{attemptId}/review")
    public ResponseEntity<?> getAttemptReview(
            @PathVariable Integer attemptId,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required"));
        }

        Optional<QuizAttempt> optAttempt = quizAttemptRepository.findById(attemptId);
        if (optAttempt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Quiz attempt not found"));
        }

        QuizAttempt attempt = optAttempt.get();
        if (!isAdmin(principal) && !principal.getId().equals(attempt.getUserId())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied"));
        }

        List<QuizAttemptAnswer> storedAnswers = quizAttemptAnswerRepository.findByAttemptIdOrderByQuestionOrderAsc(attemptId);
        if (storedAnswers.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of(
                    "message", "Detailed question-by-question answers were not recorded for this legacy attempt."
            ));
        }

        List<Integer> qIds = storedAnswers.stream().map(QuizAttemptAnswer::getQuestionId).distinct().toList();
        Map<Integer, Question> questionMap = questionRepository.findAllById(qIds).stream()
                .collect(Collectors.toMap(Question::getId, q -> q));

        List<QuizSubmissionResponse.AnswerReviewItem> reviewItems = new ArrayList<>();
        int attemptedCount = 0;
        int correctCount = 0;

        for (QuizAttemptAnswer ans : storedAnswers) {
            Question q = questionMap.get(ans.getQuestionId());
            if (q == null) continue;

            boolean attempted = (ans.getSelectedOption() != null && !ans.getSelectedOption().isBlank())
                    || (ans.getSelectedText() != null && !ans.getSelectedText().isBlank());
            if (attempted) attemptedCount++;
            if (Boolean.TRUE.equals(ans.getIsCorrect())) correctCount++;

            GradingHelper.ResolvedAnswer resolved = GradingHelper.resolveCorrectAnswer(q);

            QuizSubmissionResponse.AnswerReviewItem item = new QuizSubmissionResponse.AnswerReviewItem();
            item.setQuestionId(q.getId());
            item.setQuestionText(q.getQuestionText());
            item.setOptionA(q.getOptionA());
            item.setOptionB(q.getOptionB());
            item.setOptionC(q.getOptionC());
            item.setOptionD(q.getOptionD());
            item.setSelectedOption(ans.getSelectedOption());
            item.setSelectedText(ans.getSelectedText());
            item.setCorrectOption(resolved.getCorrectOption());
            item.setCorrectAnswerText(resolved.getCorrectAnswerText());
            item.setCorrect(Boolean.TRUE.equals(ans.getIsCorrect()));
            item.setStatus(!attempted ? "NOT_ATTEMPTED" : (Boolean.TRUE.equals(ans.getIsCorrect()) ? "CORRECT" : "WRONG"));
            item.setExplanation(q.getExplanation());
            reviewItems.add(item);
        }

        int total = attempt.getTotalQuestions() != null && attempt.getTotalQuestions() > 0
                ? attempt.getTotalQuestions()
                : reviewItems.size();
        int score = attempt.getScore() != null ? attempt.getScore() : correctCount;

        QuizSubmissionResponse resp = new QuizSubmissionResponse();
        resp.setAttemptId(attempt.getId());
        resp.setId(attempt.getId());
        resp.setUserId(attempt.getUserId());
        resp.setCategoryId(attempt.getCategoryId());
        resp.setCategoryName(resolveCategoryName(attempt.getCategoryId(), attempt.getMode()));
        resp.setMode(attempt.getMode());
        resp.setScore(score);
        resp.setTotalQuestions(total);
        resp.setAttemptedCount(attemptedCount);
        resp.setCorrectCount(score);
        resp.setWrongCount(Math.max(0, attemptedCount - score));
        resp.setUnansweredCount(Math.max(0, total - attemptedCount));
        resp.setPercentage(total > 0 ? Math.round(((double) score * 1000.0) / total) / 10.0 : 0.0);
        resp.setTimeTakenSeconds(attempt.getTimeTakenSeconds());
        resp.setStartTime(attempt.getStartTime());
        resp.setEndTime(attempt.getEndTime());
        resp.setReviewItems(reviewItems);

        return ResponseEntity.ok(resp);
    }

    // ==========================================
    // GET ALL QUIZ ATTEMPTS - ADMIN ONLY
    // ==========================================

    @GetMapping("/admin")
    public ResponseEntity<?> getAllAttemptsForAdmin(
            @RequestParam(required = false) Integer userId,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }

        List<QuizAttempt> attempts = quizAttemptRepository.findAll();
        attempts.sort(Comparator.comparing(QuizAttempt::getId, Comparator.nullsLast(Comparator.reverseOrder())));
        return ResponseEntity.ok(toEnrichedDtoList(attempts, true));
    }

    @GetMapping("/admin/paged")
    public ResponseEntity<?> getPagedAttemptsForAdmin(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) Integer categoryId,
            @RequestParam(required = false) Integer filterUserId,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }

        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));
        Page<QuizAttempt> attemptPage = quizAttemptRepository.findAdminFiltered(
                categoryId, filterUserId, PageRequest.of(safePage, safeSize)
        );

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("content", toEnrichedDtoList(attemptPage.getContent(), true));
        response.put("page", attemptPage.getNumber());
        response.put("size", attemptPage.getSize());
        response.put("totalElements", attemptPage.getTotalElements());
        response.put("totalPages", attemptPage.getTotalPages());
        return ResponseEntity.ok(response);
    }

    private List<QuizAttemptDto> toEnrichedDtoList(List<QuizAttempt> attempts, boolean includeUserName) {
        if (attempts == null || attempts.isEmpty()) {
            return Collections.emptyList();
        }

        Map<Integer, String> catMap = categoryRepository.findAll().stream()
                .collect(Collectors.toMap(Category::getId, Category::getCategoryName, (a, b) -> a));

        Map<Integer, String> userMap = includeUserName
                ? userRepository.findAll().stream()
                .collect(Collectors.toMap(User::getId, u -> u.getName() != null ? u.getName() : "User #" + u.getId(), (a, b) -> a))
                : Collections.emptyMap();

        List<Integer> attemptIds = attempts.stream().map(QuizAttempt::getId).filter(Objects::nonNull).toList();
        Set<Integer> detailedIds = attemptIds.isEmpty()
                ? Collections.emptySet()
                : new HashSet<>(quizAttemptAnswerRepository.findAttemptIdsWithDetails(attemptIds));

        List<QuizAttemptDto> result = new ArrayList<>(attempts.size());
        for (QuizAttempt a : attempts) {
            QuizAttemptDto dto = new QuizAttemptDto();
            dto.setId(a.getId());
            dto.setUserId(a.getUserId());
            if (includeUserName && a.getUserId() != null) {
                dto.setUserName(userMap.getOrDefault(a.getUserId(), "User #" + a.getUserId()));
            }
            dto.setCategoryId(a.getCategoryId());
            dto.setCategoryName(resolveCategoryNameFromMap(a.getCategoryId(), a.getMode(), catMap));
            int score = a.getScore() != null ? a.getScore() : 0;
            int total = a.getTotalQuestions() != null ? a.getTotalQuestions() : 0;
            dto.setScore(score);
            dto.setTotalQuestions(total);
            dto.setPercentage(total > 0 ? Math.round(((double) score * 1000.0) / total) / 10.0 : 0.0);
            dto.setMode(a.getMode() != null ? a.getMode() : "STANDARD");
            dto.setTimeTakenSeconds(a.getTimeTakenSeconds());
            dto.setStartTime(a.getStartTime());
            dto.setEndTime(a.getEndTime());
            dto.setHasDetailedReview(a.getId() != null && detailedIds.contains(a.getId()));
            result.add(dto);
        }
        return result;
    }

    private String resolveCategoryName(Integer categoryId, String mode) {
        if (categoryId != null) {
            return categoryRepository.findById(categoryId)
                    .map(Category::getCategoryName)
                    .orElse("Category #" + categoryId);
        }
        return resolveModeLabel(mode);
    }

    private String resolveCategoryNameFromMap(Integer categoryId, String mode, Map<Integer, String> catMap) {
        if (categoryId != null) {
            return catMap.getOrDefault(categoryId, "Category #" + categoryId);
        }
        return resolveModeLabel(mode);
    }

    private String resolveModeLabel(String mode) {
        if (mode == null) return "Assessment";
        return switch (mode.toUpperCase()) {
            case "MOCK_FULL" -> "Full Placement Mock";
            case "MOCK_TECHNICAL" -> "Technical Assessment Mock";
            case "MOCK_APTITUDE" -> "Aptitude & Reasoning Mock";
            default -> "Mixed Assessment";
        };
    }

    private boolean isAdmin(UserPrincipal principal) {
        return principal != null && principal.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equalsIgnoreCase(a.getAuthority()));
    }

    private String truncate(String val, int maxLen) {
        if (val == null || val.isEmpty()) return "";
        return val.length() <= maxLen ? val : val.substring(0, maxLen);
    }
}
