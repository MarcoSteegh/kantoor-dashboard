-- 066_wwft_client_informed.sql: cliëntinformatie (fase 3.3, P2-3, art. 34a).
-- Wanneer en hoe de cliënt is geïnformeerd. Soft requirement: de UI toont een
-- signaal bij ontbreken, maar het blokkeert de goedkeuring niet.
ALTER TABLE wwft_dossiers
  ADD COLUMN client_informed_at DATE NULL,
  ADD COLUMN client_info_method VARCHAR(50) NULL;
