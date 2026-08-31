-- 035_deadline_email_state.sql
-- Deadline-e-mails per medewerker: onthoudt per gebruiker op welke datum het
-- laatste dagelijkse deadline-overzicht is verstuurd, zodat de geplande
-- controle maximaal 1 e-mail per dag per gebruiker stuurt (geen spam).
CREATE TABLE IF NOT EXISTS deadline_email_state (
    user_id     INT          NOT NULL PRIMARY KEY,
    sent_on     DATE         NOT NULL,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;