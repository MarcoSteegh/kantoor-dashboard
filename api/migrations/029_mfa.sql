-- MFA (2FA/TOTP) voor beheerdersaccounts (RFC 6238).
-- totp_secret: base32 TOTP-geheim (NULL = niet ingesteld).
-- totp_enabled: 1 zodra de beheerder een geldige code met het geheim
-- heeft geverifieerd (enroll) of bij het inschakelen via Instellingen.
-- Idempotent: de runner voert statements één voor één uit en slaat een reeds
-- aanwezige kolom (foutcode 1060) over. Daarom staat elke kolom in haar eigen
-- ALTER TABLE: in één statement zou één al aanwezige kolom de hele migratie
-- laten falen, waarna geen enkele kolom meer wordt toegevoegd.
ALTER TABLE users
    ADD COLUMN totp_secret VARCHAR(64) NULL AFTER extension;

ALTER TABLE users
    ADD COLUMN totp_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER totp_secret;
