package com.aiquiz.quizportal.repository;

import com.aiquiz.quizportal.entity.QuizAttempt;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, Integer> {

    List<QuizAttempt> findByUserId(Integer userId);

    List<QuizAttempt> findByUserIdOrderByIdDesc(Integer userId);

    List<QuizAttempt> findByUserIdAndStartTimeAfter(Integer userId, LocalDateTime since);

    @Query("""
            SELECT a FROM QuizAttempt a
            WHERE (:categoryId IS NULL OR a.categoryId = :categoryId)
              AND (:userId IS NULL OR a.userId = :userId)
            ORDER BY a.id DESC
            """)
    Page<QuizAttempt> findAdminFiltered(
            @Param("categoryId") Integer categoryId,
            @Param("userId") Integer userId,
            Pageable pageable
    );
}