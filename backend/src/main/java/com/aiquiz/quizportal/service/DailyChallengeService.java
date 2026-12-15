package com.aiquiz.quizportal.service;

import com.aiquiz.quizportal.dto.QuestionQuizDto;
import com.aiquiz.quizportal.dto.QuizSubmissionRequest;
import com.aiquiz.quizportal.dto.QuizSubmissionResponse;
import com.aiquiz.quizportal.entity.DailyChallenge;
import com.aiquiz.quizportal.entity.DailyChallengeAttempt;
import com.aiquiz.quizportal.entity.Question;
import com.aiquiz.quizportal.entity.QuizAttempt;
import com.aiquiz.quizportal.entity.UserStreak;
import com.aiquiz.quizportal.repository.DailyChallengeAttemptRepository;
import com.aiquiz.quizportal.repository.DailyChallengeRepository;
import com.aiquiz.quizportal.repository.QuestionRepository;
import com.aiquiz.quizportal.repository.QuizAttemptRepository;
import com.aiquiz.quizportal.repository.UserStreakRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.TextStyle;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class DailyChallengeService {

    @Autowired
    private DailyChallengeRepository dailyChallengeRepository;

    @Autowired
    private DailyChallengeAttemptRepository dailyChallengeAttemptRepository;

    @Autowired
    private UserStreakRepository userStreakRepository;

    @Autowired
    private QuestionRepository questionRepository;

    @Autowired
    private QuizAttemptRepository quizAttemptRepository;

    @Autowired(required = false)
    private AchievementService achievementService;

    @Transactional
    public Map<String, Object> getTodayChallenge(Integer userId) {
        LocalDate today = LocalDate.now();

        DailyChallenge challenge = dailyChallengeRepository.findByChallengeDate(today)
                .orElseGet(() -> createDailyChallengeForDate(today));

        List<Integer> questionIds = parseQuestionIds(challenge.getQuestionIds());
        List<Question> questions = questionRepository.findAllById(questionIds);
        List<QuestionQuizDto> sanitizedQuestions = questions.stream()
                .map(QuestionQuizDto::fromEntity)
                .toList();

        boolean alreadyCompleted = dailyChallengeAttemptRepository.existsByUserIdAndChallengeDate(userId, today);
        Optional<DailyChallengeAttempt> attemptOpt = dailyChallengeAttemptRepository.findByUserIdAndChallengeDate(userId, today);

        UserStreak streak = getUserStreakEntity(userId);
        int currentStreak = calculateEffectiveStreak(streak, today);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("challengeDate", today.toString());
        result.put("alreadyCompleted", alreadyCompleted);
        result.put("currentStreak", currentStreak);
        result.put("maxStreak", streak.getMaxStreak());
        result.put("totalQuestions", sanitizedQuestions.size());
        result.put("weekActivity", buildWeekActivity(userId, today));

        if (alreadyCompleted && attemptOpt.isPresent()) {
            result.put("score", attemptOpt.get().getScore());
        }

        result.put("questions", sanitizedQuestions);
        return result;
    }

    /**
     * Server-side graded submission for Daily Challenge HTTP endpoint.
     */
    @Transactional
    public Map<String, Object> submitDailyChallengeAnswers(
            Integer userId,
            List<QuizSubmissionRequest.AnswerItem> submittedAnswers
    ) {
        LocalDate today = LocalDate.now();

        if (dailyChallengeAttemptRepository.existsByUserIdAndChallengeDate(userId, today)) {
            throw new IllegalArgumentException("You have already completed today's Daily Challenge.");
        }

        if (submittedAnswers == null || submittedAnswers.isEmpty()) {
            throw new IllegalArgumentException("Submitted answers are required.");
        }

        DailyChallenge challenge = dailyChallengeRepository.findByChallengeDate(today)
                .orElseThrow(() -> new IllegalArgumentException("Today's Daily Challenge has not been initialized."));

        List<Integer> challengeQuestionIds = parseQuestionIds(challenge.getQuestionIds());
        List<Question> challengeQuestions = questionRepository.findAllById(challengeQuestionIds);
        if (challengeQuestions.isEmpty()) {
            throw new IllegalArgumentException("No questions available for today's Daily Challenge.");
        }

        Map<Integer, QuizSubmissionRequest.AnswerItem> answerByQuestionId = new HashMap<>();
        for (QuizSubmissionRequest.AnswerItem item : submittedAnswers) {
            if (item.getQuestionId() != null) {
                answerByQuestionId.put(item.getQuestionId(), item);
            }
        }

        int score = 0;
        List<QuizSubmissionResponse.AnswerReviewItem> reviewItems = new ArrayList<>();
        for (Question q : challengeQuestions) {
            QuizSubmissionRequest.AnswerItem item = answerByQuestionId.get(q.getId());
            String selOpt = item != null && item.getSelectedOption() != null ? item.getSelectedOption().trim().toUpperCase() : "";
            String selText = item != null && item.getSelectedText() != null ? item.getSelectedText().trim() : "";
            if (selText.isEmpty() && !selOpt.isEmpty()) {
                selText = GradingHelper.getOptionText(q, selOpt);
            }

            boolean attempted = !selOpt.isEmpty() || !selText.isEmpty();
            boolean isCorrect = GradingHelper.isAnswerCorrect(q, selOpt, selText);
            if (isCorrect) {
                score++;
            }

            GradingHelper.ResolvedAnswer resolved = GradingHelper.resolveCorrectAnswer(q);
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

        Map<String, Object> response = persistDailyAttemptAndStreak(userId, today, score, challengeQuestions.size());
        response.put("reviewItems", reviewItems);
        return response;
    }

    /**
     * Backward-compatible internal/test overload used by Phase2VerificationTests.
     */
    @Transactional
    public Map<String, Object> submitDailyChallenge(Integer userId, Integer score, Integer totalQuestions) {
        LocalDate today = LocalDate.now();
        if (dailyChallengeAttemptRepository.existsByUserIdAndChallengeDate(userId, today)) {
            throw new IllegalArgumentException("You have already completed today's Daily Challenge.");
        }
        int total = (totalQuestions != null && totalQuestions > 0) ? totalQuestions : 5;
        int validScore = Math.max(0, Math.min(score != null ? score : 0, total));
        return persistDailyAttemptAndStreak(userId, today, validScore, total);
    }

    private Map<String, Object> persistDailyAttemptAndStreak(Integer userId, LocalDate today, int score, int total) {
        DailyChallengeAttempt attempt = new DailyChallengeAttempt(userId, today, score, total);
        dailyChallengeAttemptRepository.save(attempt);

        UserStreak streak = getUserStreakEntity(userId);
        LocalDate lastDate = streak.getLastCompletedDate();
        LocalDate yesterday = today.minusDays(1);

        int newCurrentStreak;
        if (yesterday.equals(lastDate)) {
            newCurrentStreak = streak.getCurrentStreak() + 1;
        } else if (today.equals(lastDate)) {
            newCurrentStreak = streak.getCurrentStreak();
        } else {
            newCurrentStreak = 1;
        }

        streak.setCurrentStreak(newCurrentStreak);
        streak.setMaxStreak(Math.max(streak.getMaxStreak(), newCurrentStreak));
        streak.setLastCompletedDate(today);
        userStreakRepository.save(streak);

        if (achievementService != null) {
            try {
                achievementService.evaluateAndUnlock(userId);
            } catch (Exception ignored) {
            }
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("success", true);
        response.put("score", score);
        response.put("totalQuestions", total);
        response.put("currentStreak", streak.getCurrentStreak());
        response.put("maxStreak", streak.getMaxStreak());
        response.put("message", "Daily Challenge completed successfully!");
        return response;
    }

    public Map<String, Object> getStreakInfo(Integer userId) {
        LocalDate today = LocalDate.now();
        UserStreak streak = getUserStreakEntity(userId);
        int effectiveStreak = calculateEffectiveStreak(streak, today);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("currentStreak", effectiveStreak);
        response.put("maxStreak", streak.getMaxStreak());
        response.put("lastCompletedDate", streak.getLastCompletedDate());
        response.put("weekActivity", buildWeekActivity(userId, today));
        return response;
    }

    private List<Map<String, Object>> buildWeekActivity(Integer userId, LocalDate today) {
        LocalDate start = today.minusDays(6);

        Set<LocalDate> dailyDates = dailyChallengeAttemptRepository.findByUserIdOrderByChallengeDateDesc(userId).stream()
                .map(DailyChallengeAttempt::getChallengeDate)
                .filter(d -> d != null && !d.isBefore(start) && !d.isAfter(today))
                .collect(Collectors.toSet());

        Map<LocalDate, Long> quizCountsByDate = new HashMap<>();
        LocalDateTime since = start.atStartOfDay();
        for (QuizAttempt qa : quizAttemptRepository.findByUserIdAndStartTimeAfter(userId, since)) {
            if (qa.getStartTime() != null) {
                LocalDate d = qa.getStartTime().toLocalDate();
                quizCountsByDate.merge(d, 1L, Long::sum);
            }
        }

        List<Map<String, Object>> week = new ArrayList<>(7);
        for (int i = 0; i < 7; i++) {
            LocalDate d = start.plusDays(i);
            long quizCount = quizCountsByDate.getOrDefault(d, 0L);
            boolean dailyDone = dailyDates.contains(d);
            Map<String, Object> dayItem = new LinkedHashMap<>();
            dayItem.put("date", d.toString());
            dayItem.put("dayLabel", d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.ENGLISH));
            dayItem.put("dailyCompleted", dailyDone);
            dayItem.put("quizzesCount", quizCount);
            dayItem.put("active", dailyDone || quizCount > 0);
            dayItem.put("isToday", d.equals(today));
            week.add(dayItem);
        }
        return week;
    }

    private UserStreak getUserStreakEntity(Integer userId) {
        return userStreakRepository.findByUserId(userId)
                .orElseGet(() -> {
                    UserStreak newStreak = new UserStreak(userId);
                    return userStreakRepository.save(newStreak);
                });
    }

    private int calculateEffectiveStreak(UserStreak streak, LocalDate today) {
        if (streak.getLastCompletedDate() == null) {
            return 0;
        }
        LocalDate yesterday = today.minusDays(1);
        if (today.equals(streak.getLastCompletedDate()) || yesterday.equals(streak.getLastCompletedDate())) {
            return streak.getCurrentStreak();
        }
        return 0;
    }

    private DailyChallenge createDailyChallengeForDate(LocalDate date) {
        List<Question> allQuestions = questionRepository.findAll();
        Collections.shuffle(allQuestions);
        List<Question> selected = allQuestions.stream().limit(5).toList();

        String questionIds = selected.stream()
                .map(q -> String.valueOf(q.getId()))
                .collect(Collectors.joining(","));

        DailyChallenge challenge = new DailyChallenge(date, null, questionIds);
        return dailyChallengeRepository.save(challenge);
    }

    private List<Integer> parseQuestionIds(String idsString) {
        if (idsString == null || idsString.isBlank()) {
            return Collections.emptyList();
        }
        return Arrays.stream(idsString.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(Integer::parseInt)
                .collect(Collectors.toList());
    }
}
