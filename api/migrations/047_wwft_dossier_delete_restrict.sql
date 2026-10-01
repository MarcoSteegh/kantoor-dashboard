-- Prevent client deletion from cascading into a hard delete of a WWFT dossier.
-- Retention dates and an archive workflow require separate policy decisions.
ALTER TABLE wwft_dossiers
  DROP FOREIGN KEY fk_wwft_dossiers_client;

ALTER TABLE wwft_dossiers
  ADD CONSTRAINT fk_wwft_dossiers_client
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT;