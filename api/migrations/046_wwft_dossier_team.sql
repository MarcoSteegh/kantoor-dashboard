-- 046_wwft_dossier_team.sql
-- Dossier team: verplichte behandelaar + optionele tweede beoordelaar.
-- De behandelaarplicht wordt in code afgedwongen (elke mutatie moet een
-- handler_id meesturen); de database bewaart alleen de verwijzing.
-- Elke kolom en elke constraint staat in een eigen statement, zodat de
-- runner een reeds aanwezige kolom (foutcode 1060) of constraint (1826)
-- kan overslaan in plaats van de hele migratie te laten falen.

ALTER TABLE wwft_dossiers
  ADD COLUMN handler_id INT NULL;

ALTER TABLE wwft_dossiers
  ADD COLUMN reviewer_id INT NULL;

ALTER TABLE wwft_dossiers
  ADD CONSTRAINT fk_wwft_dossiers_handler FOREIGN KEY (handler_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE wwft_dossiers
  ADD CONSTRAINT fk_wwft_dossiers_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL;

-- Kantoorbrede compliance-instellingen (één keer per kantoor geconfigureerd).
CREATE TABLE IF NOT EXISTS office_compliance_settings (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  setting_key VARCHAR(100) NOT NULL UNIQUE,
  setting_value JSON NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Standaardinstelling: geen verplichte tweede beoordeling voor HIGH-risico.
INSERT INTO office_compliance_settings (setting_key, setting_value)
VALUES ('compliance', '{"requireSecondReviewForHigh": false, "defaultReviewerId": null}')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);