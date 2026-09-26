-- 036_wwft.sql
-- WWFT/AMLR clientenonderzoek: een dossier per bestaande klant
-- (organisaties) met de 8 verplichte stappen uit de TIKL-richtlijn. De AMLR
-- (geldend vanaf 10 juli 2027) is verwerkt in de stapomschrijvingen en
-- review-intervallen in de app; de datalaag is versie-onafhankelijk.
CREATE TABLE IF NOT EXISTS wwft_dossiers (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    client_id        INT           NOT NULL,
    dossier_status   VARCHAR(20)   NOT NULL DEFAULT 'nieuw',
    risk_class       VARCHAR(20)   NOT NULL DEFAULT 'standaard',
    risk_override    TINYINT(1)    NOT NULL DEFAULT 0,
    risk_reason      VARCHAR(1000) NULL,
    risk_factors     TEXT          NULL,
    kvk_number       VARCHAR(10)   NULL,
    legal_form       VARCHAR(120)  NULL,
    purpose          VARCHAR(2000) NULL,
    conclusion       TEXT          NULL,
    decision         VARCHAR(1000) NULL,
    next_review_date DATE          NULL,
    created_by       INT           NULL,
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_dossiers_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    UNIQUE KEY uq_wwft_client (client_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wwft_steps (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NOT NULL,
    step_number      TINYINT       NOT NULL,
    status           VARCHAR(20)   NOT NULL DEFAULT 'open',
    completed_by     INT           NULL,
    completed_at     DATETIME      NULL,
    reference_folder VARCHAR(10)   NULL,
    reference_detail VARCHAR(255)  NULL,
    notes            TEXT          NULL,
    data             TEXT          NULL,
    CONSTRAINT fk_wwft_steps_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    UNIQUE KEY uq_wwft_step (dossier_id, step_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;