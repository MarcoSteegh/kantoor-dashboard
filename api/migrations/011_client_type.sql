ALTER TABLE clients ADD COLUMN type VARCHAR(20) NULL DEFAULT NULL AFTER simplicate_id;
CREATE INDEX idx_clients_type ON clients (type);
