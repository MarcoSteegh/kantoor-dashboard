-- 063_clients_country.sql: landcode (ISO, bijv. 'NL') uit Simplicate bewaren,
-- zodat de WWFT-prefill het land van vestiging lokaal kan invullen zonder
-- live call. Wordt gevuld door de debiteurensync; bestaande rijen krijgen de
-- waarde bij de eerstvolgende sync.
ALTER TABLE clients
  ADD COLUMN country VARCHAR(10) NULL AFTER city;
