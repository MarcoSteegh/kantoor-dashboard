-- 030_credential_rotation.sql
-- Wachtwoord-rotatie voor inlogs: onthoud het moment waarop het wachtwoord
-- voor het laatst is ingesteld/gewijzigd. Bestaande rijen krijgen de datum
-- van aanmaken als terugvalwaarde.
-- Idempotent: sql-runner negeert 'duplicate column' (foutcode 1060).
ALTER TABLE credentials
    ADD COLUMN password_changed_at DATETIME DEFAULT NULL AFTER password_encrypted;

UPDATE credentials SET password_changed_at = created_at WHERE password_changed_at IS NULL;
