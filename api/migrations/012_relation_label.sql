ALTER TABLE clients ADD COLUMN relation_label VARCHAR(50) DEFAULT NULL;
CREATE INDEX idx_clients_relation_label ON clients(relation_label);
