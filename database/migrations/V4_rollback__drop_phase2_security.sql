-- ============================================================================
-- Rollback Migration: V4_rollback__drop_phase2_security.sql
-- ============================================================================

DROP TABLE IF EXISTS quiz_attempt_answers;
-- ALTER TABLE quiz_attempts DROP COLUMN time_taken_seconds, DROP COLUMN mode;
-- ALTER TABLE users DROP COLUMN enabled;
