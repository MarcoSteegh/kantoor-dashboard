-- 038_wwft_risk_factors.sql
-- Risicofactoren tabel voor auditbare risicobeoordeling
CREATE TABLE IF NOT EXISTS wwft_risk_factors (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NOT NULL,
    factor_id        VARCHAR(100)  NOT NULL,
    category         VARCHAR(50)   NOT NULL,
    code             VARCHAR(50)   NOT NULL,
    label            VARCHAR(255)  NOT NULL,
    description      TEXT          NULL,
    impact           VARCHAR(20)   NOT NULL,
    value_json       JSON          NULL,
    source           VARCHAR(20)   NOT NULL,
    assessed_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    assessed_by      INT           NOT NULL,
    legal_basis      VARCHAR(255)  NULL,
    version          VARCHAR(20)   NOT NULL DEFAULT '1.0',
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_risk_factors_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    INDEX idx_wwft_risk_factors_dossier (dossier_id),
    INDEX idx_wwft_risk_factors_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;