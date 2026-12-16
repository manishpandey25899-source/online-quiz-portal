package com.aiquiz.quizportal;

import com.aiquiz.quizportal.config.GlobalExceptionHandler;
import com.aiquiz.quizportal.config.JwtAuthenticationFilter;
import com.aiquiz.quizportal.config.JwtUtil;
import com.aiquiz.quizportal.config.SecurityConfig;
import com.aiquiz.quizportal.controller.AdminController;
import com.aiquiz.quizportal.controller.QuestionController;
import com.aiquiz.quizportal.controller.QuizAttemptController;
import com.aiquiz.quizportal.entity.Category;
import com.aiquiz.quizportal.entity.Question;
import com.aiquiz.quizportal.entity.QuizAttempt;
import com.aiquiz.quizportal.entity.User;
import com.aiquiz.quizportal.repository.CategoryRepository;
import com.aiquiz.quizportal.repository.QuestionRepository;
import com.aiquiz.quizportal.repository.QuizAttemptAnswerRepository;
import com.aiquiz.quizportal.repository.QuizAttemptRepository;
import com.aiquiz.quizportal.repository.UserRepository;
import com.aiquiz.quizportal.service.AchievementService;
import com.aiquiz.quizportal.service.AiAnalysisService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.hamcrest.Matchers.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = {
        QuestionController.class,
        QuizAttemptController.class,
        AdminController.class
})
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtUtil.class, GlobalExceptionHandler.class})
class SecurityAndApiTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @MockitoBean
    private UserRepository userRepository;

    @MockitoBean
    private QuestionRepository questionRepository;

    @MockitoBean
    private CategoryRepository categoryRepository;

    @MockitoBean
    private QuizAttemptRepository quizAttemptRepository;

    @MockitoBean
    private QuizAttemptAnswerRepository quizAttemptAnswerRepository;

    @MockitoBean
    private AchievementService achievementService;

    @MockitoBean
    private AiAnalysisService aiAnalysisService;

    private User studentUser;
    private User adminUser;
    private User disabledUser;
    private Question sampleQuestion;
    private String studentToken;
    private String adminToken;
    private String disabledToken;

    @BeforeEach
    void setup() {
        studentUser = new User();
        studentUser.setId(10);
        studentUser.setName("Student One");
        studentUser.setEmail("student@test.edu");
        studentUser.setRole("student");
        studentUser.setEnabled(true);

        adminUser = new User();
        adminUser.setId(1);
        adminUser.setName("Admin One");
        adminUser.setEmail("admin@test.edu");
        adminUser.setRole("admin");
        adminUser.setEnabled(true);

        disabledUser = new User();
        disabledUser.setId(99);
        disabledUser.setName("Disabled User");
        disabledUser.setEmail("disabled@test.edu");
        disabledUser.setRole("student");
        disabledUser.setEnabled(false);

        Category cat = new Category();
        cat.setId(1);
        cat.setCategoryName("Java");

        sampleQuestion = new Question();
        sampleQuestion.setId(101);
        sampleQuestion.setQuestionText("Which keyword defines a class in Java?");
        sampleQuestion.setOptionA("class");
        sampleQuestion.setOptionB("struct");
        sampleQuestion.setOptionC("def");
        sampleQuestion.setOptionD("object");
        sampleQuestion.setCorrectAnswer("A");
        sampleQuestion.setExplanation("Java uses the 'class' keyword.");
        sampleQuestion.setCategory(cat);

        when(userRepository.findById(10)).thenReturn(Optional.of(studentUser));
        when(userRepository.findById(1)).thenReturn(Optional.of(adminUser));
        when(userRepository.findById(99)).thenReturn(Optional.of(disabledUser));

        studentToken = jwtUtil.generateToken(10, "student@test.edu", "student", "Student One");
        adminToken = jwtUtil.generateToken(1, "admin@test.edu", "admin", "Admin One");
        disabledToken = jwtUtil.generateToken(99, "disabled@test.edu", "student", "Disabled User");
    }

    @Test
    void categoryQuestionsRequireAuthenticationAndNeverExposeCorrectAnswer() throws Exception {
        // Unauthenticated must get 401
        mockMvc.perform(get("/api/questions/category/1"))
                .andExpect(status().isUnauthorized());

        when(questionRepository.findRandomQuestionsByCategory(1, 15)).thenReturn(List.of(sampleQuestion));

        // Authenticated student gets sanitized DTO without correctAnswer or explanation
        mockMvc.perform(get("/api/questions/category/1")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(101))
                .andExpect(jsonPath("$[0].questionText").value("Which keyword defines a class in Java?"))
                .andExpect(jsonPath("$[0].correctAnswer").doesNotExist())
                .andExpect(jsonPath("$[0].explanation").doesNotExist());
    }

    @Test
    void studentCannotAccessAdminEndpointsAndDisabledUserIsRejected() throws Exception {
        mockMvc.perform(get("/api/questions")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/admin/stats")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/questions/category/1")
                        .header("Authorization", "Bearer " + disabledToken))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/admin/stats")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
    }

    @Test
    void serverGradesQuizAnswersAndRejectsClientOnlyScorePayload() throws Exception {
        // Payload without answers must be rejected (prevents score spoofing)
        mockMvc.perform(post("/api/attempts/save")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryId\":1,\"score\":15,\"totalQuestions\":15}"))
                .andExpect(status().isBadRequest());

        when(questionRepository.findAllById(anyList())).thenReturn(List.of(sampleQuestion));
        when(categoryRepository.findById(1)).thenReturn(Optional.of(sampleQuestion.getCategory()));
        when(quizAttemptRepository.save(any(QuizAttempt.class))).thenAnswer(inv -> {
            QuizAttempt a = inv.getArgument(0);
            a.setId(500);
            return a;
        });

        String submitBody = new ObjectMapper().writeValueAsString(Map.of(
                "categoryId", 1,
                "mode", "STANDARD",
                "timeTakenSeconds", 45,
                "answers", List.of(Map.of(
                        "questionId", 101,
                        "selectedOption", "B",
                        "selectedText", "struct"
                ))
        ));

        // Even though client sent wrong answer "B", server grades score = 0 and returns explanation
        mockMvc.perform(post("/api/attempts/submit")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submitBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.attemptId").value(500))
                .andExpect(jsonPath("$.score").value(0))
                .andExpect(jsonPath("$.wrongCount").value(1))
                .andExpect(jsonPath("$.reviewItems[0].correctOption").value("A"))
                .andExpect(jsonPath("$.reviewItems[0].explanation").value("Java uses the 'class' keyword."));
    }

    @Test
    void quizSubmissionDoesNotReturn401WhenAchievementOrDatabaseErrorOccurs() throws Exception {
        when(questionRepository.findAllById(anyList())).thenReturn(List.of(sampleQuestion));
        when(categoryRepository.findById(1)).thenReturn(Optional.of(sampleQuestion.getCategory()));
        when(quizAttemptRepository.save(any(QuizAttempt.class))).thenAnswer(inv -> {
            QuizAttempt a = inv.getArgument(0);
            a.setId(501);
            return a;
        });

        String submitBody = new ObjectMapper().writeValueAsString(Map.of(
                "categoryId", 1,
                "mode", "STANDARD",
                "timeTakenSeconds", 30,
                "answers", List.of(Map.of(
                        "questionId", 101,
                        "selectedOption", "A",
                        "selectedText", "class"
                ))
        ));

        // 1. Non-fatal achievement failure must not fail quiz submission
        doThrow(new RuntimeException("Badge table unavailable"))
                .when(achievementService).evaluateAndUnlock(10);

        mockMvc.perform(post("/api/attempts/submit")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submitBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.attemptId").value(501))
                .andExpect(jsonPath("$.score").value(1));

        // 2. Database failure during answer persistence must return 503, never 401
        when(quizAttemptAnswerRepository.saveAll(anyList()))
                .thenThrow(new QueryTimeoutException("Connection timed out"));

        mockMvc.perform(post("/api/attempts/submit")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submitBody))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("Service Unavailable"));

        // 3. Transient database failure during JWT user lookup must return 503, never 401
        when(userRepository.findById(10)).thenThrow(new QueryTimeoutException("DB idle socket closed"));

        mockMvc.perform(post("/api/attempts/submit")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submitBody))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("Service Unavailable"));

        // 4. Malformed/invalid JWT still returns 401 Unauthorized
        mockMvc.perform(post("/api/attempts/submit")
                        .header("Authorization", "Bearer invalid.jwt.token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(submitBody))
                .andExpect(status().isUnauthorized());
    }
}
