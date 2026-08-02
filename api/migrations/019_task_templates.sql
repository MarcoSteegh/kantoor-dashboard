-- 019_task_templates.sql
-- Sjablonen voor terugkerende taken (jaarlijks te herhalen)

CREATE TABLE IF NOT EXISTS task_templates (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    title VARCHAR(200) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'In voorbereiding',
    dossier_type VARCHAR(100) NULL,
    priority VARCHAR(50) NULL,
    user_id INT NULL,
    notes TEXT,
    recurrence VARCHAR(20) NOT NULL DEFAULT 'yearly',
    deadline_month INT NULL COMMENT 'Maand (1-12) waarin deadline valt',
    deadline_day INT NULL COMMENT 'Dag van de maand (1-31)',
    last_used_year INT NULL,
    created_by INT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_task_templates_recurrence (recurrence)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
