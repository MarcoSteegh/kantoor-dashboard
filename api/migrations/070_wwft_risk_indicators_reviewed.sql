-- 070_wwft_risk_indicators_reviewed.sql: bevestiging dat de risico-indicatoren
-- zijn nagelopen en dat geen van toepassing is (WWFT art. 9 / AMLR art. 14).
-- 1 betekent: alle indicatoren beoordeeld, geen enkele van toepassing.
-- NULL/0 (default) betekent: nog niet vastgelegd (ook alle bestaande rijen).
ALTER TABLE wwft_dossiers
  ADD COLUMN risk_indicators_reviewed TINYINT(1) NOT NULL DEFAULT 0;

INSERT INTO db_version (version, name) VALUES (70, '070_wwft_risk_indicators_reviewed.sql');
