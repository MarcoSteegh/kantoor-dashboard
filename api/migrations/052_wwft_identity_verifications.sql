-- 052_wwft_identity_verifications.sql
-- Identificatie en verificatie van natuurlijke personen (Wwft art. 10-13).
--
-- Own datavorm van het kantoorformulier P1-02 "Vastlegging identificatie in
-- kader van de WWFT" (versie 1 februari 2022). Dit is een vastlegging van de
-- identificatiegegevens van een natuurlijk persoon; de cliëntgegevens op
-- dossierniveau (KvK-nummer, naam, adres van de entiteit) blijven op het
-- dossier staan.
--
-- Bewust NIET opgenomen: het BSN-nummer. Het formulier P1-02 vraagt daarom
-- "ten behoeve van de salarisadministratie of verzorgen IB-plicht", en dat is
-- geen WWFT-identificatie-eis. Een BSN is een nationaal identificatienummer
-- (gevoelige persoonsgegeven) waarop de AVG geen bijzondere categorie
-- kent -- de art. 9-categorieën zijn o.a. ras, gezondheid en geaardheid --
-- maar dat op grond van art. 5 lid 1 sub c (dataminimalisatie) en de
-- beveiligingseisen van Wwft art. 46 niet in een CDD-dossier hoort. Wie het
-- nodig heeft, legt het buiten dit dossier vast.
CREATE TABLE IF NOT EXISTS wwft_identity_verifications (
    id                     INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id             INT           NOT NULL,
    person_key             VARCHAR(100)  NOT NULL,
    role                   VARCHAR(30)   NOT NULL,
    full_name              VARCHAR(200)  NOT NULL,
    address_line           VARCHAR(255)  NULL,
    postal_code            VARCHAR(20)   NULL,
    city                   VARCHAR(120)  NULL,
    phone_fixed            VARCHAR(40)   NULL,
    phone_mobile           VARCHAR(40)   NULL,
    email                  VARCHAR(254)  NULL,
    verification_method    VARCHAR(120)  NULL,
    document_type          VARCHAR(60)   NOT NULL,
    document_number        VARCHAR(100)  NOT NULL,
    document_issue_date    DATE          NULL,
    document_issue_place   VARCHAR(120)  NULL,
    document_valid_until   DATE          NULL,
    birth_date             DATE          NULL,
    birth_place            VARCHAR(120)  NULL,
    gender                 VARCHAR(20)   NULL,
    nationality            VARCHAR(120)  NULL,
    evidence_reference     VARCHAR(255)  NULL,
    source_form            VARCHAR(50)   NOT NULL DEFAULT 'P1-02',
    source_form_version    VARCHAR(50)   NOT NULL DEFAULT '1 februari 2022',
    identified_at          DATE          NOT NULL,
    identified_by          INT           NOT NULL,
    created_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_identity_verifications_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    UNIQUE KEY uq_wwft_identity_verification (dossier_id, person_key),
    INDEX idx_wwft_identity_verifications_dossier (dossier_id),
    INDEX idx_wwft_identity_verifications_role (role),
    INDEX idx_wwft_identity_verifications_valid_until (document_valid_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;