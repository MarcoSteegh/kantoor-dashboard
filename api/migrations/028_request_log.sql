-- Request-logging met timing: elke API-request krijgt een regel met duur,
-- zichtbaar in het Status-scherm (api/health.php) als per-endpoint
-- response-tijden. Idempotent.
-- Opschoning (> 90 dagen) loopt mee met cleanupOldRecords().
CREATE TABLE IF NOT EXISTS request_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    method VARCHAR(10) NOT NULL,
    endpoint VARCHAR(200) NOT NULL,
    status SMALLINT NOT NULL,
    duration_ms INT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_request_created (created_at),
    INDEX idx_request_endpoint (endpoint),
    INDEX idx_request_duration (duration_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
