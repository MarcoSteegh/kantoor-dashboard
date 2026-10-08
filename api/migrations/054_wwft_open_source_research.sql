-- 054_wwft_open_source_research.sql
-- Open Source Research (OSR): handmatig onderzoeksinstrument.
-- Eén onderzoek-regel per dossier (status/zoeksessies/snapshot); hits hangen
-- daaronder en bewaren per bevinding een gefixeerde subject-administratie
-- (type + label zoals op het moment van vinden).
CREATE TABLE IF NOT EXISTS wwft_open_source_research (
    id             INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id     INT          NOT NULL,
    status         VARCHAR(20)  NOT NULL DEFAULT 'NOT_STARTED',
    research_log   JSON         NULL,
    last_snapshot  JSON         NULL,
    last_run_at    DATETIME     NULL,
    last_run_by    INT          NULL,
    next_search_at DATE         NULL,
    reviewed_by    INT          NULL,
    reviewed_at    DATETIME     NULL,
    created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_osr_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    CONSTRAINT fk_wwft_osr_run_by FOREIGN KEY (last_run_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_wwft_osr_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE KEY uq_wwft_osr_dossier (dossier_id),
    INDEX idx_wwft_osr_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wwft_osr_hits (
    id                   INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id           INT           NOT NULL,
    research_id          INT           NOT NULL,
    subject_type         VARCHAR(30)   NOT NULL,
    subject_id           VARCHAR(100)  NOT NULL,
    subject_label        VARCHAR(255)  NOT NULL,
    category             VARCHAR(30)   NOT NULL,
    query                TEXT          NOT NULL,
    source_name          VARCHAR(255)  NOT NULL DEFAULT '',
    url                  VARCHAR(1024) NULL,
    title                VARCHAR(512)  NULL,
    found_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    found_by             INT           NOT NULL,
    identity_match       VARCHAR(30)   NULL,
    source_type          VARCHAR(30)   NULL,
    source_reliability   VARCHAR(5)    NULL,
    wwft_relevance       VARCHAR(30)   NULL,
    relevance_note       TEXT          NULL,
    risk_factor_category VARCHAR(30)   NULL,
    outcome              VARCHAR(30)   NOT NULL DEFAULT 'PENDING',
    confirmed_by         INT           NULL,
    confirmed_at         DATETIME      NULL,
    created_at           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_osr_hits_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    CONSTRAINT fk_wwft_osr_hits_research FOREIGN KEY (research_id) REFERENCES wwft_open_source_research(id) ON DELETE CASCADE,
    CONSTRAINT fk_wwft_osr_hits_found_by FOREIGN KEY (found_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_wwft_osr_hits_confirmed FOREIGN KEY (confirmed_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_wwft_osr_hits_dossier (dossier_id),
    INDEX idx_wwft_osr_hits_research (research_id),
    INDEX idx_wwft_osr_hits_status (outcome)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;