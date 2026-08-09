-- Actieve sessies bijhouden met een 'laatst gezien'-hartslag, zodat de
-- Status-teller (api/health.php) echte actieve sessies telt en verlopen
-- sessies opgeruimd kunnen worden (api/auth.php). Idempotent.
ALTER TABLE active_sessions ADD COLUMN last_activity DATETIME NULL AFTER ip_address;
CREATE INDEX idx_active_sessions_last_activity ON active_sessions (last_activity);
-- Bestaande rijen mogen meetellen vanaf hun aanmaakmoment.
UPDATE active_sessions SET last_activity = created_at WHERE last_activity IS NULL;
