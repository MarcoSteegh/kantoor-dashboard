-- Migration 010: contactgegevens voor gesynchroniseerde Simplicate-relaties
ALTER TABLE clients ADD COLUMN email VARCHAR(255) NULL AFTER last_name;
ALTER TABLE clients ADD COLUMN phone VARCHAR(50) NULL AFTER email;

INSERT INTO db_version (version, name) VALUES (10, 'client_contact_details');
