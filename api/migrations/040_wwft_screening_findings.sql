-- 040_wwft_screening_findings.sql
-- Screening bevindingen (PEP, sancties, adverse media, etc.)
CREATE TABLE IF NOT EXISTS wwft_screening_findings (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NOT NULL,
    finding_id       VARCHAR(100)  NOT NULL,
    type             VARCHAR(50)   NOT NULL,
    screened_at      DATETIME      NOT NULL,
    screened_by      VARCHAR(20)   NOT NULL,
    status           VARCHAR(30)   NOT NULL,
    details          TEXT          NULL,
    source           VARCHAR(255)  NULL,
    reference_id     VARCHAR(255)  NULL,
    reviewed_at      DATETIME      NULL,
    reviewed_by      INT           NULL,
    resolution       VARCHAR(30)   NULL,
    linked_mandatory_measures JSON NULL,
    regulatory_source VARCHAR(20)  NOT NULL DEFAULT 'INTERNAL_POLICY',
    legal_basis      VARCHAR(255)  NULL,
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_screening_findings_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    INDEX idx_wwft_screening_findings_dossier (dossier_id),
    INDEX idx_wwft_screening_findings_type (type),
    INDEX idx_wwft_screening_findings_status (status),
    INDEX idx_wwft_screening_findings_regulatory_source (regulatory_source)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;