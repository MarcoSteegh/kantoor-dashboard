-- 068_wwft_staff_compliance.sql: opleiding/doorlichting en VOG per medewerker
-- (fase 4, kantoor-governance). Eén rij per gebruiker; alles optioneel.
-- user_id is INT (gelijk aan users.id) met CASCADE: bij verwijderen van een
-- gebruiker verdwijnt ook zijn compliance-rij.
CREATE TABLE IF NOT EXISTS wwft_staff_compliance (
  user_id INT NOT NULL PRIMARY KEY,
  training_topic VARCHAR(200) NULL,
  training_at DATE NULL,
  screened_at DATE NULL,
  screening_result VARCHAR(120) NULL,
  vog_valid_until DATE NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_staff_compliance_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
