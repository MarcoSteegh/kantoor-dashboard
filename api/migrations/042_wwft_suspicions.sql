-- 042_wwft_suspicions.sql
-- Verdachtes / STR meldingen (Art. 69)
CREATE TABLE IF NOT EXISTS wwft_suspicions (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NOT NULL,
    suspicion_id     VARCHAR(100)  NOT NULL,
    type             VARCHAR(30)   NOT NULL,
    description      TEXT          NOT NULL,
    detected_at      DATETIME      NOT NULL,
    detected_by      INT           NOT NULL,
    status           VARCHAR(20)   NOT NULL DEFAULT 'REPORTED',
    str_reported_at  DATETIME      NULL,
    str_reference    VARCHAR(100)  NULL,
    legal_basis      VARCHAR(50)   NOT NULL DEFAULT 'AMLR Art. 69',
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_suspicions_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    INDEX idx_wwft_suspicions_dossier (dossier_id),
    INDEX idx_wwft_suspicions_status (status),
    INDEX idx_wwft_suspicions_type (type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;