-- Anker voor de afgeleide reviewtermijn (AMLR art. 26 lid 2).
-- last_review_date is de datum waarop de cliëntgegevens voor het laatst zijn
-- geactualiseerd; next_review_date wordt daarvan afgeleid op basis van de
-- risicoklasse (hoog 1 jaar, standaard 2 jaar, laag 5 jaar).
-- Bestaande dossiers blijven NULL: dan geldt created_at als anker.
ALTER TABLE wwft_dossiers
  ADD COLUMN last_review_date DATE NULL AFTER next_review_date;