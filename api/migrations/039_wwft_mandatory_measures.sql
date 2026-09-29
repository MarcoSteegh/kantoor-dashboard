-- 039_wwft_mandatory_measures.sql
-- Wettelijk verplichte maatregelen (onafhankelijk van risicoprofiel)
CREATE TABLE IF NOT EXISTS wwft_mandatory_measures (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NOT NULL,
    measure_id       VARCHAR(100)  NOT NULL,
    type             VARCHAR(50)   NOT NULL,
    legal_basis      VARCHAR(255)  NOT NULL,
    label            VARCHAR(255)  NOT NULL,
    description      TEXT          NULL,
    blocks_completion BOOLEAN      NOT NULL DEFAULT FALSE,
    prohibits_relationship BOOLEAN  NOT NULL DEFAULT FALSE,
    requires_senior_approval BOOLEAN NOT NULL DEFAULT FALSE,
    applies_to_profiles JSON        NULL,
    required_actions  JSON         NULL,
    completed        BOOLEAN       NOT NULL DEFAULT FALSE,
    status           VARCHAR(20)   NOT NULL DEFAULT 'PENDING',
    completed_at     DATETIME      NULL,
    completed_by     INT           NULL,
    evidence_doc_id  INT           NULL,
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_mandatory_measures_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    INDEX idx_wwft_mandatory_measures_dossier (dossier_id),
    INDEX idx_wwft_mandatory_measures_type (type),
    INDEX idx_wwft_mandatory_measures_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;