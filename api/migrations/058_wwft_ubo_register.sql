-- UBO-register: raadpleging, uittreksel en terugmelding (Wwft art. 4 lid 2, 10c).
--
-- Vóór het aangaan van een nieuwe relatie moet zijn vastgesteld of de UBO in het
-- UBO-register staat; bij een discrepantie geldt de terugmeldplicht (sinds
-- 01-10-2024 ook voor ontvangen uittreksels, gesanctioneerd bij niet-nakoming).
-- Deze tabel legt per dossier vast dát is geraadpleegd, met welke uitkomst, en
-- bij een discrepantie of en wanneer is teruggemeld aan de KvK.
--
-- Eén record per dossier (de laatste stand telt); opslag vervangt de vorige
-- stand in één transactie met audit, zoals de andere WWFT-subentiteiten.
-- De goedkeuringsgate eist voor een rechtspersoon een check-record, en bij een
-- discrepantie een terugmelding.
CREATE TABLE IF NOT EXISTS wwft_ubo_register_checks (
    id                INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id        INT UNSIGNED  NOT NULL,
    checked_at        DATE          NULL,
    checked_by        INT UNSIGNED  NULL,
    method            ENUM('raadpleging', 'uittreksel', 'bevestigingsbrief') NULL,
    source            VARCHAR(255)  NULL,
    outcome           ENUM('match', 'no_registration', 'discrepancy') NULL,
    discrepancy_details TEXT        NULL,
    reported_to_kvk_at DATE         NULL,
    kvk_reference     VARCHAR(120)  NULL,
    notes             TEXT          NULL,
    created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ubo_register_dossier (dossier_id),
    INDEX idx_ubo_register_outcome (outcome)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;