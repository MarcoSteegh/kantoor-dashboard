-- Gebruikers krijgen een optioneel e-mailadres (nieuw- en bewerkveld in het medewerkersbeheer).
ALTER TABLE users ADD COLUMN email VARCHAR(255) NULL AFTER name;