package com.aiquiz.quizportal.repository;

import com.aiquiz.quizportal.entity.QuizAttemptAnswer;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface QuizAttemptAnswerRepository extends JpaRepository<QuizAttemptAnswer, Integer> {

    List<QuizAttemptAnswer> findByAttemptIdOrderByQuestionOrderAsc(Integer attemptId);

    boolean existsByAttemptId(Integer attemptId);

    @Query("SELECT DISTINCT a.attemptId FROM QuizAttemptAnswer a WHERE a.attemptId IN :attemptIds")
    List<Integer> findAttemptIdsWithDetails(List<Integer> attemptIds);
}
