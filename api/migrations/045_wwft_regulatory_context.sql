-- 045_wwft_regulatory_context.sql
-- Regulatory Context per dossier: leidend voor welk regime en welke
-- artikelen van toepassing zijn.
--
-- Idempotentie, en waarom:
--
-- 1. `ADD COLUMN IF NOT EXISTS` wordt hier bewust NIET gebruikt. Die variant
--    kent alleen MariaDB; op MySQL 8 geeft hij een syntaxfout in plaats van
--    iets over te slaan. De migratierunner voert statements één voor één uit
--    en slaat een reeds aanwezige kolom (MySQL-fout 1060) over, dus een
--    gewone ADD COLUMN volstaat en werkt op beide engines.
--
-- 2. Elke kolom staat in haar eigen ALTER TABLE. In één gigantische
--    ALTER TABLE zou één al aanwezige kolom de hele migratie laten falen,
--    waarna geen enkele nieuwe kolom meer toegevoegd wordt en de migratie
--    bij elke poging opnieuw vastloopt. Per statement kan de runner de
--    al aanwezige kolom overslaan en de ontbrekende toevoegen. De AFTER-
--    verwijzingen slaan op de voorgaande kolom in deze reeks en blijven dus
--    geldig.
--
-- 3. Voor de indexen is een information_schema-controle nodig, omdat MySQL
--    `CREATE INDEX IF NOT EXISTS` niet kent en een tweede aanroep anders
--    alle volgende migraties zou blokkeren.

ALTER TABLE wwft_dossiers
  ADD COLUMN regime ENUM('WWFT', 'AMLR') NOT NULL DEFAULT 'WWFT' AFTER client_id;

ALTER TABLE wwft_dossiers
  ADD COLUMN regime_effective_date DATE NOT NULL DEFAULT '2023-01-01' AFTER regime;

ALTER TABLE wwft_dossiers
  ADD COLUMN applicable_ruleset_version VARCHAR(50) DEFAULT 'WWFT-2023' AFTER regime_effective_date;

ALTER TABLE wwft_dossiers
  ADD COLUMN transition_rule_version VARCHAR(50) NULL AFTER applicable_ruleset_version;

ALTER TABLE wwft_dossiers
  ADD COLUMN applicable_articles_json JSON NULL AFTER transition_rule_version;

ALTER TABLE wwft_dossiers
  ADD COLUMN regulatory_context_json JSON NULL AFTER applicable_articles_json;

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
