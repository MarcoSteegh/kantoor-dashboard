ALTER TABLE users ADD COLUMN extension VARCHAR(20) NULL AFTER role;

CREATE TABLE IF NOT EXISTS call_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    client_id INT NULL,
    phone_number VARCHAR(50) NOT NULL,
    extension VARCHAR(20) NOT NULL,
    status ENUM('initiated','ringing','connected','completed','failed','cancelled') NOT NULL DEFAULT 'initiated',
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    ended_at DATETIME NULL,
    duration_seconds INT NULL,
    notes TEXT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
    INDEX idx_call_log_user (user_id, started_at),
    INDEX idx_call_log_client (client_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
