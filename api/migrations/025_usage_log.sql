-- Gebruiksstatistieken: welke modules/tabs gebruikers bezoeken, zichtbaar
-- in het Status-scherm van de app (api/health.php). Idempotent.
-- Opschoning (> 90 dagen) loopt mee met cleanupOldRecords().
CREATE TABLE IF NOT EXISTS usage_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    mode VARCHAR(50) NOT NULL,
    view_id VARCHAR(50) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_usage_created (created_at),
    INDEX idx_usage_mode (mode),
    INDEX idx_usage_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
