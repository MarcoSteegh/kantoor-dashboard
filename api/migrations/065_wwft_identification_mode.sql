-- 065_wwft_identification_mode.sql: wijze van identificatie (fase 3.2, P2-2).
-- NULL betekent: niet vastgelegd (ook alle bestaande rijen). 'remote' mag
-- alleen bij risicoklasse laag/normaal; 'taken_over' vereist een reden.
ALTER TABLE wwft_identity_verifications
  ADD COLUMN identification_mode ENUM('in_person', 'remote', 'taken_over') NULL,
  ADD COLUMN mode_reason VARCHAR(500) NULL;
