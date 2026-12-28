-- 075_mfa_login_tokens.sql
-- Eenmalige MFA-login-tokens (anti-replay): jti wordt bij verbruik gemarkeerd.

CREATE TABLE IF NOT EXISTS mfa_login_tokens (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    jti CHAR(32) NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_mfa_login_tokens_jti (jti),
    KEY idx_mfa_login_tokens_expires (expires_at),
    KEY idx_mfa_login_tokens_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO db_version (version, name) VALUES (75, '075_mfa_login_tokens.sql');
