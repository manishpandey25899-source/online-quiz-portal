package com.aiquiz.quizportal.service;

import com.aiquiz.quizportal.entity.Question;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class GradingHelperTest {

    private Question buildQuestion(String correctAnswer) {
        Question q = new Question();
        q.setId(1);
        q.setQuestionText("What is JVM?");
        q.setOptionA("Java Virtual Machine");
        q.setOptionB("Java Variable Method");
        q.setOptionC("Java Verified Mode");
        q.setOptionD("Java Version Manager");
        q.setCorrectAnswer(correctAnswer);
        return q;
    }

    @Test
    void gradesLetterBasedCorrectAnswerAccurately() {
        Question q = buildQuestion("A");
        assertTrue(GradingHelper.isAnswerCorrect(q, "A", "Java Virtual Machine"));
        assertTrue(GradingHelper.isAnswerCorrect(q, "", "java virtual machine"));
        assertFalse(GradingHelper.isAnswerCorrect(q, "B", "Java Variable Method"));
        assertFalse(GradingHelper.isAnswerCorrect(q, "", ""));
    }

    @Test
    void gradesTextBasedCorrectAnswerAccuratelyEvenWithOptionShuffling() {
        Question q = buildQuestion("Java Virtual Machine");
        GradingHelper.ResolvedAnswer resolved = GradingHelper.resolveCorrectAnswer(q);
        assertEquals("A", resolved.getCorrectOption());
        assertEquals("Java Virtual Machine", resolved.getCorrectAnswerText());

        // Shuffled option where text matches even if UI label differs
        assertTrue(GradingHelper.isAnswerCorrect(q, "C", "Java Virtual Machine"));
        // Reject contradictory text
        assertFalse(GradingHelper.isAnswerCorrect(q, "A", "Java Variable Method"));
    }
}
