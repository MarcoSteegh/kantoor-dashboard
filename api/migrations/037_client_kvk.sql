-- 037_client_kvk.sql
-- KvK-nummer per klant, gevuld via de bestaande "Sync met Simplicate"
-- (velden coc_code + Rechtsvorm1). Was eerder aanwezig en in migratie 005
-- verwijderd; wordt opnieuw toegevoegd omdat de WWFT/AMLR-prefill en het
-- overzicht het nummer lokaal willen lezen zonder per klant een live call.
ALTER TABLE clients ADD COLUMN kvk_number VARCHAR(20) NULL AFTER simplicate_id;