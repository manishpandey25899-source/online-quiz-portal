-- ============================================================================
-- Migration: V4__phase2_security_and_exam_history.sql
-- Description: Adds account enabled status, attempt metadata, and persistent
--              per-question attempt answers.
-- Compatible with MySQL 8.0+ (idempotent, non-destructive).
-- ============================================================================

-- 1. Account enable/disable flag on users
SET @col_users_enabled := (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'enabled'
);
SET @sql_users_enabled := IF(@col_users_enabled = 0,
    'ALTER TABLE users ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT TRUE',
    'SELECT 1'
);
PREPARE stmt_users_enabled FROM @sql_users_enabled;
EXECUTE stmt_users_enabled;
DEALLOCATE PREPARE stmt_users_enabled;

-- 2. Exam mode column on quiz_attempts
SET @col_qa_mode := (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'quiz_attempts' AND column_name = 'mode'
);
SET @sql_qa_mode := IF(@col_qa_mode = 0,
    'ALTER TABLE quiz_attempts ADD COLUMN mode VARCHAR(30) DEFAULT ''STANDARD''',
    'SELECT 1'
);
PREPARE stmt_qa_mode FROM @sql_qa_mode;
EXECUTE stmt_qa_mode;
DEALLOCATE PREPARE stmt_qa_mode;

-- 3. Duration column on quiz_attempts
SET @col_qa_time := (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'quiz_attempts' AND column_name = 'time_taken_seconds'
);
SET @sql_qa_time := IF(@col_qa_time = 0,
    'ALTER TABLE quiz_attempts ADD COLUMN time_taken_seconds INT DEFAULT NULL',
    'SELECT 1'
);
PREPARE stmt_qa_time FROM @sql_qa_time;
EXECUTE stmt_qa_time;
DEALLOCATE PREPARE stmt_qa_time;

-- 4. Persistent per-question answer history for server-side grading & review
CREATE TABLE IF NOT EXISTS quiz_attempt_answers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    attempt_id INT NOT NULL,
    question_id INT NOT NULL,
    question_order INT DEFAULT 0,
    selected_option VARCHAR(10) DEFAULT NULL,
    selected_text VARCHAR(500) DEFAULT NULL,
    correct_answer VARCHAR(500) NOT NULL,
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_qaa_attempt_id (attempt_id),
    INDEX idx_qaa_question_id (question_id),
    CONSTRAINT fk_qaa_attempt FOREIGN KEY (attempt_id) REFERENCES quiz_attempts(id) ON DELETE CASCADE,
    CONSTRAINT fk_qaa_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
