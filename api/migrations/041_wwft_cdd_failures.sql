-- 041_wwft_cdd_failures.sql
-- CDD failures (Art. 21) - onmogelijk CDD uit te voeren
CREATE TABLE IF NOT EXISTS wwft_cdd_failures (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NOT NULL,
    failure_id       VARCHAR(100)  NOT NULL,
    type             VARCHAR(50)   NOT NULL,
    details          TEXT          NOT NULL,
    detected_at      DATETIME      NOT NULL,
    detected_by      INT           NOT NULL,
    status           VARCHAR(20)   NOT NULL DEFAULT 'OPEN',
    investigation_steps JSON       NULL,
    consequence      VARCHAR(30)   NOT NULL,
    resolved_at      DATETIME      NULL,
    resolved_by      INT           NULL,
    resolution       TEXT          NULL,
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_cdd_failures_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    INDEX idx_wwft_cdd_failures_dossier (dossier_id),
    INDEX idx_wwft_cdd_failures_type (type),
    INDEX idx_wwft_cdd_failures_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;