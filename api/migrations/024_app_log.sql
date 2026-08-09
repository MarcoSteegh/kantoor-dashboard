-- Toepassingsfoutenlogboek: vastgelegde fouten en waarschuwingen, zichtbaar
-- in het Status-scherm van de app (api/health.php). Idempotent.
CREATE TABLE IF NOT EXISTS app_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    level VARCHAR(20) NOT NULL DEFAULT 'error',
    message TEXT NOT NULL,
    context VARCHAR(255) NULL,
    user_id INT NULL,
    ip_address VARCHAR(45) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_app_log_created (created_at),
    INDEX idx_app_log_level (level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
