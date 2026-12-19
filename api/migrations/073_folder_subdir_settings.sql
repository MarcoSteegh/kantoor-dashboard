-- 073_folder_subdir_settings.sql
-- Centrale opslag in de database voor submapnamen van de Mappenstructuur
CREATE TABLE IF NOT EXISTS app_settings (
    setting_key VARCHAR(100) PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES
    ('folder_subdir_business', 'Ondernemingen'),
    ('folder_subdir_private', 'Particulieren');

INSERT INTO db_version (version, name) VALUES (73, '073_folder_subdir_settings.sql');
