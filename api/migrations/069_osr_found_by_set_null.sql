-- 069_osr_found_by_set_null.sql: een vertrekkende medewerker mag geen
-- weesgebruikersfout veroorzaken. found_by wordt NULL-baar met
-- ON DELETE SET NULL (gelijk aan confirmed_by/reviewed_by); het actor-spoor
-- blijft bewaard in wwft_audit_trail.
ALTER TABLE wwft_osr_hits MODIFY COLUMN found_by INT NULL;
ALTER TABLE wwft_osr_hits DROP FOREIGN KEY fk_wwft_osr_hits_found_by;
ALTER TABLE wwft_osr_hits
  ADD CONSTRAINT fk_wwft_osr_hits_found_by FOREIGN KEY (found_by) REFERENCES users (id) ON DELETE SET NULL;
