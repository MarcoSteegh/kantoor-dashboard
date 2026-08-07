-- Vul de rechtsvorm in voor organisaties zonder herkenbare rechtsvorm.
-- Na 022 resteren organisaties met lege/NULL rechtsvorm (geen suffix in de naam);
-- vrijwel al die handelsnamen zijn eenmanszaken. Stg./Stichting-prefix wordt apart
-- als stichting gezet. Idempotent: raakt alleen records zonder rechtsvorm.
UPDATE clients SET legal_form = 'stichting'
WHERE type = 'organization'
  AND (legal_form IS NULL OR legal_form = '')
  AND UPPER(name) LIKE 'STG.%';

UPDATE clients SET legal_form = 'eenmanszaak'
WHERE type = 'organization'
  AND (legal_form IS NULL OR legal_form = '')
  AND name IS NOT NULL
  AND TRIM(name) <> '';
