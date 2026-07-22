-- Migration 009: Simplicate synchronisatie
-- Voegt kolommen toe voor Simplicate data en een sync_log tabel

-- Nieuwe kolommen voor Simplicate data
ALTER TABLE clients ADD COLUMN simplicate_id VARCHAR(100) NULL AFTER client_number;
ALTER TABLE clients ADD COLUMN first_name VARCHAR(100) NULL AFTER name;
ALTER TABLE clients ADD COLUMN last_name_prefix VARCHAR(50) NULL AFTER first_name;
ALTER TABLE clients ADD COLUMN last_name VARCHAR(100) NULL AFTER last_name_prefix;
ALTER TABLE clients ADD COLUMN street VARCHAR(200) NULL AFTER birthdate;
ALTER TABLE clients ADD COLUMN house_number VARCHAR(20) NULL AFTER street;
ALTER TABLE clients ADD COLUMN addition VARCHAR(50) NULL AFTER house_number;
ALTER TABLE clients ADD COLUMN postcode VARCHAR(10) NULL AFTER addition;
ALTER TABLE clients ADD COLUMN city VARCHAR(100) NULL AFTER postcode;
ALTER TABLE clients ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER city;
ALTER TABLE clients ADD COLUMN synced_at DATETIME NULL AFTER is_active;

-- Index voor Simplicate ID opzoeking
ALTER TABLE clients ADD INDEX idx_clients_simplicate_id (simplicate_id);

-- Sync log tabel voor het bijhouden van synchronisaties
CREATE TABLE IF NOT EXISTS sync_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    sync_type VARCHAR(50) NOT NULL,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    finished_at DATETIME NULL,
    status ENUM('running','completed','failed') NOT NULL DEFAULT 'running',
    records_fetched INT NOT NULL DEFAULT 0,
    records_created INT NOT NULL DEFAULT 0,
    records_updated INT NOT NULL DEFAULT 0,
    records_deactivated INT NOT NULL DEFAULT 0,
    error_message TEXT NULL,
    INDEX idx_sync_log_started (started_at),
    INDEX idx_sync_log_type (sync_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Database versie bijwerken
INSERT INTO db_version (version, name) VALUES (9, 'simplicate_sync');
