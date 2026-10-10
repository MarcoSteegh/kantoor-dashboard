-- Hernoeming van de risicoklasse 'standaard' naar 'normaal'.
--
-- De NBA-richtsnoeren WWFT en de NOB-handreiking hanteren drie risicoprofielen:
-- laag, normaal en hoog. Het woord "standaard" hoort uitsluitend bij de VORM van
-- het cliëntenonderzoek (vereenvoudigd / standaard / verscherpt), niet bij het
-- risiconiveau. Beide begrippen door elkaar gebruiken maakte het dossier
-- onleesbaar bij een toetsing.
--
-- risk_class is VARCHAR(20) en geen ENUM, dus dit is een waardewijziging zonder
-- schema-breuk. De engine-identifiers LOW/STANDARD/HIGH blijven ongewijzigd; die
-- zijn taalneutraal en geen dossierwaarde.
--
-- Idempotent: herhaald uitvoeren is een no-op zodra er geen 'standaard' meer is.
UPDATE wwft_dossiers
   SET risk_class = 'normaal'
 WHERE risk_class = 'standaard';

-- Migratie 036 zette de kolomdefault op 'standaard'. Migraties zijn historie en
-- blijven ongewijzigd, dus de default wordt hier meegenomen: zonder deze ALTER
-- zou een dossier dat buiten de API om ontstaat alsnog 'standaard' krijgen.
ALTER TABLE wwft_dossiers
  ALTER COLUMN risk_class SET DEFAULT 'normaal';