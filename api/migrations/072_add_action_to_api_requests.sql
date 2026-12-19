-- 072_add_action_to_api_requests.sql
-- Voegt action-kolom toe aan api_requests voor upload-rate-limiting
ALTER TABLE api_requests
    ADD COLUMN action VARCHAR(100) NULL DEFAULT NULL AFTER user_id,
    ADD INDEX idx_api_requests_user_action (user_id, action, requested_at);

INSERT INTO db_version (version, name) VALUES (72, '072_add_action_to_api_requests.sql');
