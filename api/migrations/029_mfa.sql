-- MFA (2FA/TOTP) voor beheerdersaccounts (RFC 6238).
-- totp_secret: base32 TOTP-geheim (NULL = niet ingesteld).
-- totp_enabled: 1 zodra de beheerder een geldige code met het geheim
-- heeft geverifieerd (enroll) of bij het inschakelen via Instellingen.
-- Idempotent: sql-runner negeert 'duplicate column' (foutcode 1060).
ALTER TABLE users
    ADD COLUMN totp_secret VARCHAR(64) NULL AFTER extension,
    ADD COLUMN totp_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER totp_secret;
