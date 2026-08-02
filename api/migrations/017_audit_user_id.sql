-- 017_audit_user_id.sql
-- Voeg user_id toe aan audit_log voor filteren op gebruiker

ALTER TABLE audit_log
    ADD COLUMN user_id INT NULL AFTER entity_id,
    ADD INDEX idx_audit_user (user_id);
