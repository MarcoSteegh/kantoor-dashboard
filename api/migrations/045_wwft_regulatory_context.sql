-- 045_wwft_regulatory_context.sql
-- Regulatory Context per dossier: leidend voor welk regime en welke
-- artikelen van toepassing zijn.
--
-- De kolommen zijn idempotent toegevoegd. De indexen worden vooraf op
-- information_schema gecontroleerd, omdat MySQL (in tegenstelling tot
-- MariaDB) `CREATE INDEX IF NOT EXISTS` niet kent en een tweede aanroep
-- anders alle volgende migraties zou blokkeren.

ALTER TABLE wwft_dossiers
  ADD COLUMN IF NOT EXISTS regime ENUM('WWFT', 'AMLR') NOT NULL DEFAULT 'WWFT' AFTER client_id,
  ADD COLUMN IF NOT EXISTS regime_effective_date DATE NOT NULL DEFAULT '2023-01-01' AFTER regime,
  ADD COLUMN IF NOT EXISTS applicable_ruleset_version VARCHAR(50) DEFAULT 'WWFT-2023' AFTER regime_effective_date,
  ADD COLUMN IF NOT EXISTS transition_rule_version VARCHAR(50) NULL AFTER applicable_ruleset_version,
  ADD COLUMN IF NOT EXISTS applicable_articles_json JSON NULL AFTER transition_rule_version,
  ADD COLUMN IF NOT EXISTS regulatory_context_json JSON NULL AFTER applicable_articles_json;

SET @idx_regime := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'wwft_dossiers'
    AND INDEX_NAME = 'idx_wwft_dossiers_regime'
);
SET @stmt := IF(@idx_regime = 0,
  'CREATE INDEX idx_wwft_dossiers_regime ON wwft_dossiers(regime)',
  'DO 0');
PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;

SET @idx_effective := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'wwft_dossiers'
    AND INDEX_NAME = 'idx_wwft_dossiers_regime_effective'
);
SET @stmt := IF(@idx_effective = 0,
  'CREATE INDEX idx_wwft_dossiers_regime_effective ON wwft_dossiers(regime_effective_date)',
  'DO 0');
PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
