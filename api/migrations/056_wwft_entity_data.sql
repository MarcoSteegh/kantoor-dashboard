-- Wettelijke minimumgegevens van de cliënt (Wwft art. 33 lid 2).
--
-- Het dossier verwijst nu alleen naar client_id; de vastlegging van de
-- entiteitsgegevens zelf hoort bij het dossier. Verplicht bij
-- client_category = 'rechtspersoon'; bij een eenmanszaak of particulier zijn
-- de velden niet van toepassing (een eenmanszaak heeft geen statutaire naam,
-- geen handelsnaam en geen land van statutaire zetel).
--
-- entity_data_source legt vast waar de gegevens vandaan kwamen: het app-stelsel,
-- een ontvangen uittreksel van het UBO-register, of de bron waaruit de gegevens
-- werden overgenomen. De app bewaart de gegevens, niet de documenten.
ALTER TABLE wwft_dossiers
  ADD COLUMN statutory_name      VARCHAR(200) NULL AFTER legal_form,
  ADD COLUMN trade_name         VARCHAR(200) NULL AFTER statutory_name,
  ADD COLUMN entity_address_line VARCHAR(255) NULL AFTER trade_name,
  ADD COLUMN entity_postal_code VARCHAR(20)  NULL AFTER entity_address_line,
  ADD COLUMN entity_city        VARCHAR(120) NULL AFTER entity_postal_code,
  ADD COLUMN entity_country     VARCHAR(120) NULL AFTER entity_city,
  ADD COLUMN seat_country       VARCHAR(120) NULL AFTER entity_country,
  ADD COLUMN entity_data_source VARCHAR(255) NULL AFTER seat_country;
