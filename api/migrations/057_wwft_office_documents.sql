-- Kantoorbrede risicoanalyse (KRA) en schriftelijk risicobeleid (Wwft art. 2b/2c).
--
-- De wet eist dat het risicobeleid schriftelijk is vastgelegd, aantoonbaar,
-- actueel en op verzoek toonbaar. Deze tabel legt elke versie vast met
-- vaststeller, datums en verwijzing naar het bewijsstuk. Versies worden
-- toegevoegd, niet vervangen: de geschiedenis blijft toetsbaar.
--
-- doc_type is 'risk_assessment' (KRA) of 'policy' (risicobeleid). review_due_date
-- is de datum waarop de versie moet zijn herzien; een verstreken datum blokkeert
-- geen dossiers, maar wordt als signaal getoond.
CREATE TABLE IF NOT EXISTS wwft_office_documents (
    id               INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    doc_type         ENUM('risk_assessment', 'policy') NOT NULL,
    version          VARCHAR(40)   NOT NULL,
    title            VARCHAR(200)  NOT NULL,
    summary          TEXT          NULL,
    approved_by      INT UNSIGNED  NULL,
    approved_at      DATE          NULL,
    effective_date   DATE          NULL,
    review_due_date  DATE          NULL,
    evidence_reference VARCHAR(255) NULL,
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_office_documents_type (doc_type, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
