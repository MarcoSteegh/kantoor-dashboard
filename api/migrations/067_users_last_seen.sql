-- 067_users_last_seen.sql: laatste dashboardbezoek per gebruiker, voor het
-- "Nieuw voor jou"-overzicht (toegewezen/gewijzigde taken en planningitems
-- sinds het vorige bezoek). NULL betekent: nog nooit gemeten; dan geldt de
-- afgelopen 7 dagen als venster. (Fase 4-governance schuift door naar 068.)
ALTER TABLE users
  ADD COLUMN last_seen_at DATETIME NULL;
