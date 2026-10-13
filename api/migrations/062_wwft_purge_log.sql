-- 062_wwft_purge_log.sql: logboek voor gecontroleerd wissen na de bewaartermijn
-- (fase 2.3, P1-3). Elke uitvoering van POST action=retention_purge schrijft
-- hier één rij: wat is opgeschoond (aantallen per tabel, geen inhoud) en met
-- welk resultaat. Het logboek zelf wordt nooit gewist.
CREATE TABLE IF NOT EXISTS wwft_purge_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dossier_id INT UNSIGNED NOT NULL,
  purged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  purged_by INT UNSIGNED NULL,
  scope_json LONGTEXT NULL,
  result ENUM('completed', 'failed') NOT NULL DEFAULT 'completed',
  error_message VARCHAR(500) NULL,
  INDEX idx_purge_log_dossier (dossier_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
