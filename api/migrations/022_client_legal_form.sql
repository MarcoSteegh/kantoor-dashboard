-- Rechtsvorm per organisatieklant toevoegen voor type-specifieke bulkgeneratie.
ALTER TABLE clients
    ADD COLUMN legal_form VARCHAR(50) NULL AFTER relation_manager;

-- Backfill op basis van de klantnaam (alleen organisaties; personen hebben geen rechtsvorm).
UPDATE clients SET legal_form = 'bv' WHERE type = 'organization' AND (name LIKE '%B.V.%' OR name LIKE '% BV' OR name REGEXP '(^| )B\\.?V\\.?( |$)');
UPDATE clients SET legal_form = 'nv' WHERE type = 'organization' AND name LIKE '%N.V.%';
UPDATE clients SET legal_form = 'vof' WHERE type = 'organization' AND (name LIKE '%V.O.F.%' OR name LIKE '% VOF' OR name REGEXP '(^| )V\\.?O\\.?F\\.?( |$)');
UPDATE clients SET legal_form = 'cv' WHERE type = 'organization' AND (name LIKE '%C.V.%' OR name REGEXP '(^| )C\\.?V\\.?( |$)');
UPDATE clients SET legal_form = 'maatschap' WHERE type = 'organization' AND (name LIKE '%Maatschap%' OR name LIKE '%Mts.%');
UPDATE clients SET legal_form = 'stichting' WHERE type = 'organization' AND name LIKE '%Stichting%';
UPDATE clients SET legal_form = 'vereniging' WHERE type = 'organization' AND name LIKE '%Vereniging%';
UPDATE clients SET legal_form = 'cooperatie' WHERE type = 'organization' AND (name LIKE '%Coöperatie%' OR name LIKE '%Cooperatie%' OR name LIKE '%U.A.%');
