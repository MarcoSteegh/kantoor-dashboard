-- 006_security_hardening.sql
-- Account lockout: user_id kolom toevoegen op login_attempts
-- API rate limiting: nieuwe api_requests tabel

ALTER TABLE login_attempts ADD COLUMN user_id INT NULL AFTER id;
CREATE INDEX idx_login_user ON login_attempts (user_id, attempted_at);

CREATE TABLE IF NOT EXISTS api_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_api_requests_user (user_id, requested_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
