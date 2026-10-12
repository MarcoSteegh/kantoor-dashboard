-- Vorm van het cliëntenonderzoek en de acceptatiebeslissing (fase 1.4).
--
-- De risicoklasse (laag/normaal/hoog) beschrijft het risiconiveau; de VORM van
-- het cliëntenonderzoek (standaard/vereenvoudigd/verscherpt, art. 3/6/8) is een
-- aparte as met een eigen motivering. "Onacceptabel" is geen risicoklasse maar
-- een acceptatiebeslissing en staat daarom apart, niet in risk_class. Het vrije
-- tekstveld `decision` blijft de schriftelijke motivering.
--
-- acceptance_decision stuurt de levenscyclus: 'weigeren' en 'beeindigen' zetten
-- relationship_refused_at / relationship_ended_at, consistent met de meldplicht-
-- en bewaarlogica.
ALTER TABLE wwft_dossiers
  ADD COLUMN acceptance_decision ENUM('accepteren', 'accepteren_met_maatregelen', 'weigeren', 'beeindigen') NULL AFTER decision,
  ADD COLUMN cdd_form ENUM('standaard', 'vereenvoudigd', 'verscherpt') NULL AFTER acceptance_decision,
  ADD COLUMN cdd_form_reason TEXT NULL AFTER cdd_form;