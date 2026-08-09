-- Foutmeldingen in app_log kunnen door een beheerder als opgelost worden
-- gemarkeerd (api/errors.php). Idempotent: draait één keer via db_version.
ALTER TABLE app_log ADD COLUMN resolved_at DATETIME NULL AFTER ip_address;
ALTER TABLE app_log ADD COLUMN resolved_by INT NULL AFTER resolved_at;
CREATE INDEX idx_app_log_resolved ON app_log (resolved_at);
