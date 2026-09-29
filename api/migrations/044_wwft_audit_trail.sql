-- 044_wwft_audit_trail.sql
-- Audit Trail voor alle juridische beslissingen en wijzigingen
CREATE TABLE IF NOT EXISTS wwft_audit_trail (
    id               BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NULL,
    timestamp        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    user_id          INT           NOT NULL,
    action           VARCHAR(100)  NOT NULL,
    entity           VARCHAR(50)   NOT NULL,
    entity_id        VARCHAR(100)  NOT NULL,
    field            VARCHAR(100)  NULL,
    old_value_json   JSON          NULL,
    new_value_json   JSON          NULL,
    source           VARCHAR(20)   NOT NULL,
    regime           VARCHAR(10)   NOT NULL,
    workflow_version VARCHAR(20)   NOT NULL,
    calculation_version VARCHAR(20) NULL,
    ip_address       VARCHAR(45)   NULL,
    user_agent       TEXT          NULL,
    CONSTRAINT fk_wwft_audit_trail_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE SET NULL,
    INDEX idx_wwft_audit_trail_dossier (dossier_id),
    INDEX idx_wwft_audit_trail_user (user_id),
    INDEX idx_wwft_audit_trail_entity (entity, entity_id),
    INDEX idx_wwft_audit_trail_timestamp (timestamp),
    INDEX idx_wwft_audit_trail_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;