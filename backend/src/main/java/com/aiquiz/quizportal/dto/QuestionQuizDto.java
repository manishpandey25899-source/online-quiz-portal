package com.aiquiz.quizportal.dto;

import com.aiquiz.quizportal.entity.Question;

/**
 * Sanitized question DTO used during graded assessments and daily challenges.
 * Deliberately excludes correctAnswer and explanation so students cannot inspect
 * answers in network responses or browser storage before submitting.
 */
public class QuestionQuizDto {

    private Integer id;
    private String questionText;
    private String optionA;
    private String optionB;
    private String optionC;
    private String optionD;
    private Integer categoryId;
    private String categoryName;

    public QuestionQuizDto() {
    }

    public static QuestionQuizDto fromEntity(Question q) {
        QuestionQuizDto dto = new QuestionQuizDto();
        dto.setId(q.getId());
        dto.setQuestionText(q.getQuestionText());
        dto.setOptionA(q.getOptionA());
        dto.setOptionB(q.getOptionB());
        dto.setOptionC(q.getOptionC());
        dto.setOptionD(q.getOptionD());
        if (q.getCategory() != null) {
            dto.setCategoryId(q.getCategory().getId());
            dto.setCategoryName(q.getCategory().getCategoryName());
        }
        return dto;
    }

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getQuestionText() { return questionText; }
    public void setQuestionText(String questionText) { this.questionText = questionText; }

    public String getOptionA() { return optionA; }
    public void setOptionA(String optionA) { this.optionA = optionA; }

    public String getOptionB() { return optionB; }
    public void setOptionB(String optionB) { this.optionB = optionB; }

    public String getOptionC() { return optionC; }
    public void setOptionC(String optionC) { this.optionC = optionC; }

    public String getOptionD() { return optionD; }
    public void setOptionD(String optionD) { this.optionD = optionD; }

    public Integer getCategoryId() { return categoryId; }
    public void setCategoryId(Integer categoryId) { this.categoryId = categoryId; }

    public String getCategoryName() { return categoryName; }
    public void setCategoryName(String categoryName) { this.categoryName = categoryName; }
}
