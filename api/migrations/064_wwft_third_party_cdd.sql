-- 064_wwft_third_party_cdd.sql: cliëntenonderzoek door derden (fase 3.1, P2-1).
-- JSON met type ('outsourcing'|'reliance'), instelling, datum, motivering en
-- optioneel de intern verantwoordelijke. NULL betekent: zelf uitgevoerd.
ALTER TABLE wwft_dossiers
  ADD COLUMN cdd_third_party_json LONGTEXT NULL;
