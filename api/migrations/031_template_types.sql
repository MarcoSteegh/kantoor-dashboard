-- 031_template_types.sql
-- Vaste documenten naast sjablonen in de Modellenbank:
--  - type ('template' | 'document'): bestaande rijen blijven 'template'.
--  - file_type uitgebreid met 'pdf' voor vaste documenten.
--  - is_pinned ('Belangrijk') voor handboek/dossierindeling bovenaan.
--  - updated_at voor 'bijgewerkt op' en vervangen van bestanden.

ALTER TABLE templates
    MODIFY COLUMN file_type ENUM('docx','xlsx','pdf') NOT NULL,
    ADD COLUMN type ENUM('template','document') NOT NULL DEFAULT 'template' AFTER category,
    ADD COLUMN is_pinned TINYINT(1) NOT NULL DEFAULT 0 AFTER file_type,
    ADD COLUMN updated_at DATETIME NULL DEFAULT NULL AFTER created_at;

UPDATE templates SET type = 'template' WHERE type IS NULL;
UPDATE templates SET is_pinned = 0 WHERE is_pinned IS NULL;
UPDATE templates SET updated_at = created_at WHERE updated_at IS NULL;
