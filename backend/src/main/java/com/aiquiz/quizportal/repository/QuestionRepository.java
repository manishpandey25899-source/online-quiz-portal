package com.aiquiz.quizportal.repository;

import com.aiquiz.quizportal.entity.Question;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface QuestionRepository extends JpaRepository<Question, Integer> {

    List<Question> findByCategoryId(Integer categoryId);

    @Query(
            value = "SELECT * FROM questions WHERE category_id = ?1 ORDER BY RANDOM() LIMIT ?2",
            nativeQuery = true
    )
    List<Question> findRandomQuestionsByCategory(
            Integer categoryId,
            Integer limit
    );

    @Query("""
            SELECT q FROM Question q
            WHERE (:categoryId IS NULL OR q.category.id = :categoryId)
              AND (:search IS NULL OR :search = ''
                   OR LOWER(q.questionText) LIKE LOWER(CONCAT('%', :search, '%'))
                   OR LOWER(COALESCE(q.explanation, '')) LIKE LOWER(CONCAT('%', :search, '%')))
            ORDER BY q.id DESC
            """)
    Page<Question> searchQuestions(
            @Param("categoryId") Integer categoryId,
            @Param("search") String search,
            Pageable pageable
    );
}