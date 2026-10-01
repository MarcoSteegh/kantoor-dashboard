CREATE TABLE IF NOT EXISTS wwft_senior_approvals (
    id                BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id        INT           NOT NULL,
    measure_id        VARCHAR(100)  NOT NULL,
    requirements_hash CHAR(64)      NOT NULL,
    approved_by       INT           NOT NULL,
    approved_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    approval_note     TEXT          NOT NULL,
    CONSTRAINT fk_wwft_senior_approvals_dossier FOREIGN KEY (dossier_id)
      REFERENCES wwft_dossiers(id) ON DELETE RESTRICT,
    UNIQUE KEY uq_wwft_senior_approval (dossier_id, measure_id, requirements_hash),
    INDEX idx_wwft_senior_approvals_dossier (dossier_id, approved_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
