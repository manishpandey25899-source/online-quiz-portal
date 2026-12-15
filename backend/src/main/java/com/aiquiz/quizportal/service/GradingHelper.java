package com.aiquiz.quizportal.service;

import com.aiquiz.quizportal.entity.Question;

/**
 * Shared server-side grading helper supporting both legacy option-text answers
 * and standardized option-letter answers (A/B/C/D).
 */
public final class GradingHelper {

    private GradingHelper() {
    }

    public static class ResolvedAnswer {
        private final String correctOption;
        private final String correctAnswerText;

        public ResolvedAnswer(String correctOption, String correctAnswerText) {
            this.correctOption = correctOption;
            this.correctAnswerText = correctAnswerText;
        }

        public String getCorrectOption() { return correctOption; }
        public String getCorrectAnswerText() { return correctAnswerText; }
    }

    /**
     * Resolves a Question's stored correctAnswer into both its option letter (A-D)
     * and its full option text.
     */
    public static ResolvedAnswer resolveCorrectAnswer(Question q) {
        if (q == null || q.getCorrectAnswer() == null) {
            return new ResolvedAnswer("", "");
        }
        String raw = q.getCorrectAnswer().trim();
        String upper = raw.toUpperCase();

        switch (upper) {
            case "A":
                return new ResolvedAnswer("A", safe(q.getOptionA()));
            case "B":
                return new ResolvedAnswer("B", safe(q.getOptionB()));
            case "C":
                return new ResolvedAnswer("C", safe(q.getOptionC()));
            case "D":
                return new ResolvedAnswer("D", safe(q.getOptionD()));
            default:
                break;
        }

        if (equalsNormalized(raw, q.getOptionA())) {
            return new ResolvedAnswer("A", safe(q.getOptionA()));
        }
        if (equalsNormalized(raw, q.getOptionB())) {
            return new ResolvedAnswer("B", safe(q.getOptionB()));
        }
        if (equalsNormalized(raw, q.getOptionC())) {
            return new ResolvedAnswer("C", safe(q.getOptionC()));
        }
        if (equalsNormalized(raw, q.getOptionD())) {
            return new ResolvedAnswer("D", safe(q.getOptionD()));
        }

        return new ResolvedAnswer("", raw);
    }

    /**
     * Resolves the option text for a selected option letter (A/B/C/D).
     */
    public static String getOptionText(Question q, String optionLetter) {
        if (q == null || optionLetter == null) {
            return "";
        }
        switch (optionLetter.trim().toUpperCase()) {
            case "A": return safe(q.getOptionA());
            case "B": return safe(q.getOptionB());
            case "C": return safe(q.getOptionC());
            case "D": return safe(q.getOptionD());
            default: return "";
        }
    }

    /**
     * Evaluates whether a student's selected option or text matches the question's correct answer.
     * Supports option shuffling (matching by selectedText) as well as standard option letters.
     */
    public static boolean isAnswerCorrect(Question q, String selectedOption, String selectedText) {
        if (q == null) {
            return false;
        }
        boolean hasOption = selectedOption != null && !selectedOption.trim().isEmpty();
        boolean hasText = selectedText != null && !selectedText.trim().isEmpty();
        if (!hasOption && !hasText) {
            return false;
        }

        ResolvedAnswer resolved = resolveCorrectAnswer(q);

        // When client sends the chosen option's text (including shuffled options),
        // evaluate strictly against that text so a shuffled label never mis-grades.
        if (hasText && !resolved.getCorrectAnswerText().isEmpty()) {
            return equalsNormalized(selectedText, resolved.getCorrectAnswerText());
        }

        if (hasOption) {
            String cleanOpt = selectedOption.trim().toUpperCase();
            if (!resolved.getCorrectOption().isEmpty() && cleanOpt.equals(resolved.getCorrectOption())) {
                return true;
            }
            String mappedText = getOptionText(q, cleanOpt);
            if (!mappedText.isEmpty() && equalsNormalized(mappedText, resolved.getCorrectAnswerText())) {
                return true;
            }
        }

        return false;
    }

    private static boolean equalsNormalized(String a, String b) {
        return a != null && b != null && a.trim().equalsIgnoreCase(b.trim());
    }

    private static String safe(String val) {
        return val != null ? val.trim() : "";
    }
}
