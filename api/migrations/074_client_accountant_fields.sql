-- 074_client_accountant_fields.sql
-- Simplicate accountancy-velden (accountant, assistant_accountant) opslaan op de klant

ALTER TABLE clients ADD COLUMN accountant VARCHAR(100) NULL;
ALTER TABLE clients ADD COLUMN assistant_accountant VARCHAR(100) NULL;

INSERT INTO db_version (version, name) VALUES (74, '074_client_accountant_fields.sql');
