ALTER TABLE clients ADD COLUMN relation_manager VARCHAR(100) DEFAULT NULL;
CREATE INDEX idx_clients_relation_manager ON clients(relation_manager);
