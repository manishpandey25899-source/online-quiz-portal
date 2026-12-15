package com.aiquiz.quizportal.controller;

import com.aiquiz.quizportal.config.UserPrincipal;
import com.aiquiz.quizportal.dto.QuestionQuizDto;
import com.aiquiz.quizportal.entity.Category;
import com.aiquiz.quizportal.entity.Question;
import com.aiquiz.quizportal.repository.CategoryRepository;
import com.aiquiz.quizportal.repository.QuestionRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/questions")
public class QuestionController {

    @Autowired
    private QuestionRepository questionRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    private boolean isAdmin(UserPrincipal principal) {
        return principal != null && principal.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equalsIgnoreCase(a.getAuthority()));
    }

    // ==========================================
    // GET ALL QUESTIONS - ADMIN ONLY
    // ==========================================

    @GetMapping
    public ResponseEntity<?> getAllQuestions(@AuthenticationPrincipal UserPrincipal principal) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }
        return ResponseEntity.ok(questionRepository.findAll());
    }

    // ==========================================
    // PAGINATED & SEARCHABLE QUESTIONS - ADMIN ONLY
    // ==========================================

    @GetMapping("/paged")
    public ResponseEntity<?> getPagedQuestions(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) Integer categoryId,
            @RequestParam(required = false) String search,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }

        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));
        String cleanSearch = (search != null && !search.trim().isEmpty()) ? search.trim() : null;

        Page<Question> resultPage = questionRepository.searchQuestions(categoryId, cleanSearch, PageRequest.of(safePage, safeSize));

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("content", resultPage.getContent());
        response.put("page", resultPage.getNumber());
        response.put("size", resultPage.getSize());
        response.put("totalElements", resultPage.getTotalElements());
        response.put("totalPages", resultPage.getTotalPages());
        return ResponseEntity.ok(response);
    }

    // ==========================================
    // GET SANITIZED RANDOM QUESTIONS BY CATEGORY (AUTHENTICATED STUDENTS)
    // Never exposes correctAnswer or explanation during active exam
    // ==========================================

    @GetMapping("/category/{id}")
    public ResponseEntity<?> getQuestionsByCategory(
            @PathVariable Integer id,
            @RequestParam(defaultValue = "15") int count,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required."));
        }
        int safeCount = Math.min(50, Math.max(1, count));
        List<Question> questions = questionRepository.findRandomQuestionsByCategory(id, safeCount);
        List<QuestionQuizDto> sanitized = questions.stream().map(QuestionQuizDto::fromEntity).toList();
        return ResponseEntity.ok(sanitized);
    }

    // ==========================================
    // ADD QUESTION - ADMIN ONLY
    // ==========================================

    @PostMapping
    public ResponseEntity<?> addQuestion(
            @RequestParam(required = false) Integer userId,
            @RequestBody Question question,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }

        String validationError = validateQuestionPayload(question);
        if (validationError != null) {
            return ResponseEntity.badRequest().body(validationError);
        }

        Optional<Category> categoryOptional = categoryRepository.findById(question.getCategory().getId());
        if (categoryOptional.isEmpty()) {
            return ResponseEntity.badRequest().body("Category Not Found.");
        }

        question.setId(null);
        question.setCategory(categoryOptional.get());
        trimQuestionFields(question);

        Question savedQuestion = questionRepository.save(question);
        return ResponseEntity.ok(savedQuestion);
    }

    // ==========================================
    // BULK IMPORT QUESTIONS (JSON ARRAY) - ADMIN ONLY
    // ==========================================

    @PostMapping("/bulk")
    public ResponseEntity<?> bulkImportQuestions(
            @RequestBody List<Map<String, Object>> rows,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }
        if (rows == null || rows.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Questions array cannot be empty."));
        }
        if (rows.size() > 200) {
            return ResponseEntity.badRequest().body(Map.of("message", "Maximum 200 questions per bulk import batch."));
        }

        Map<Integer, Category> categoriesById = new HashMap<>();
        Map<String, Category> categoriesByName = new HashMap<>();
        for (Category c : categoryRepository.findAll()) {
            categoriesById.put(c.getId(), c);
            if (c.getCategoryName() != null) {
                categoriesByName.put(c.getCategoryName().trim().toLowerCase(), c);
            }
        }

        List<Question> validQuestions = new ArrayList<>();
        List<String> errors = new ArrayList<>();

        for (int i = 0; i < rows.size(); i++) {
            Map<String, Object> row = rows.get(i);
            int rowNum = i + 1;
            try {
                Question q = new Question();
                q.setQuestionText(str(row.get("questionText")));
                q.setOptionA(str(row.get("optionA")));
                q.setOptionB(str(row.get("optionB")));
                q.setOptionC(str(row.get("optionC")));
                q.setOptionD(str(row.get("optionD")));
                q.setCorrectAnswer(str(row.get("correctAnswer")));
                q.setExplanation(str(row.get("explanation")));

                Category resolvedCat = resolveCategoryFromRow(row, categoriesById, categoriesByName);
                if (resolvedCat == null) {
                    errors.add("Row " + rowNum + ": Valid categoryId or categoryName is required.");
                    continue;
                }
                q.setCategory(resolvedCat);

                String err = validateQuestionPayload(q);
                if (err != null) {
                    errors.add("Row " + rowNum + ": " + err);
                    continue;
                }

                trimQuestionFields(q);
                validQuestions.add(q);
            } catch (Exception ex) {
                errors.add("Row " + rowNum + ": Invalid question format.");
            }
        }

        List<Question> saved = validQuestions.isEmpty() ? Collections.emptyList() : questionRepository.saveAll(validQuestions);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("importedCount", saved.size());
        result.put("skippedCount", errors.size());
        result.put("errors", errors);
        return ResponseEntity.ok(result);
    }

    // ==========================================
    // UPDATE QUESTION - ADMIN ONLY
    // ==========================================

    @PutMapping("/{id}")
    public ResponseEntity<?> updateQuestion(
            @PathVariable Integer id,
            @RequestParam(required = false) Integer userId,
            @RequestBody Question question,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }

        Optional<Question> questionOptional = questionRepository.findById(id);
        if (questionOptional.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Question Not Found");
        }

        String validationError = validateQuestionPayload(question);
        if (validationError != null) {
            return ResponseEntity.badRequest().body(validationError);
        }

        Optional<Category> categoryOptional = categoryRepository.findById(question.getCategory().getId());
        if (categoryOptional.isEmpty()) {
            return ResponseEntity.badRequest().body("Category Not Found.");
        }

        Question existingQuestion = questionOptional.get();
        existingQuestion.setQuestionText(question.getQuestionText().trim());
        existingQuestion.setOptionA(question.getOptionA().trim());
        existingQuestion.setOptionB(question.getOptionB().trim());
        existingQuestion.setOptionC(question.getOptionC().trim());
        existingQuestion.setOptionD(question.getOptionD().trim());
        existingQuestion.setCorrectAnswer(question.getCorrectAnswer().trim());
        existingQuestion.setExplanation(question.getExplanation() != null ? question.getExplanation().trim() : null);
        existingQuestion.setCategory(categoryOptional.get());

        Question updatedQuestion = questionRepository.save(existingQuestion);
        return ResponseEntity.ok(updatedQuestion);
    }

    // ==========================================
    // DELETE QUESTION - ADMIN ONLY
    // ==========================================

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteQuestion(
            @PathVariable Integer id,
            @RequestParam(required = false) Integer userId,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (!isAdmin(principal)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Access Denied. Admin only."));
        }

        if (!questionRepository.existsById(id)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Question Not Found");
        }

        questionRepository.deleteById(id);
        return ResponseEntity.ok("Question Deleted Successfully");
    }

    private String validateQuestionPayload(Question q) {
        if (q == null) return "Question payload is required.";
        if (isBlank(q.getQuestionText())) return "Question text is required.";
        if (isBlank(q.getOptionA()) || isBlank(q.getOptionB()) || isBlank(q.getOptionC()) || isBlank(q.getOptionD())) {
            return "All four options (A, B, C, D) are required.";
        }
        if (isBlank(q.getCorrectAnswer())) return "Correct answer is required.";
        if (q.getCategory() == null || q.getCategory().getId() == null) return "Category is required.";
        return null;
    }

    private void trimQuestionFields(Question q) {
        q.setQuestionText(q.getQuestionText().trim());
        q.setOptionA(q.getOptionA().trim());
        q.setOptionB(q.getOptionB().trim());
        q.setOptionC(q.getOptionC().trim());
        q.setOptionD(q.getOptionD().trim());
        q.setCorrectAnswer(q.getCorrectAnswer().trim());
        if (q.getExplanation() != null) {
            String exp = q.getExplanation().trim();
            q.setExplanation(exp.isEmpty() ? null : exp);
        }
    }

    private Category resolveCategoryFromRow(Map<String, Object> row,
                                            Map<Integer, Category> byId,
                                            Map<String, Category> byName) {
        Object catIdObj = row.get("categoryId");
        if (catIdObj == null && row.get("category") instanceof Map<?, ?> catMap) {
            catIdObj = catMap.get("id");
        }
        if (catIdObj != null && !catIdObj.toString().isBlank()) {
            try {
                int id = Integer.parseInt(catIdObj.toString().trim());
                if (byId.containsKey(id)) return byId.get(id);
            } catch (NumberFormatException ignored) {}
        }
        String catName = str(row.get("categoryName"));
        if (!catName.isEmpty()) {
            return byName.get(catName.toLowerCase());
        }
        return null;
    }

    private boolean isBlank(String val) {
        return val == null || val.trim().isEmpty();
    }

    private String str(Object obj) {
        return obj != null ? obj.toString().trim() : "";
    }
}
