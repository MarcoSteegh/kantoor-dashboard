-- 043_wwft_ubo_structure.sql
-- UBO Structuur (Graafmodel) conform AMLR Hoofdstuk IV (Art. 51-60)
CREATE TABLE IF NOT EXISTS wwft_ubo_structure (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id       INT           NOT NULL,
    client_id        INT           NOT NULL,
    nodes_json       JSON          NOT NULL,
    edges_json       JSON          NOT NULL,
    root_node_id     VARCHAR(100)  NOT NULL,
    ubo_identified   BOOLEAN       NOT NULL DEFAULT FALSE,
    gaps_json        JSON          NULL,
    complex_structure BOOLEAN      NOT NULL DEFAULT FALSE,
    determination_status VARCHAR(30) NOT NULL DEFAULT 'NOT_INVESTIGATED',
    legal_basis_json JSON          NULL,
    last_assessed_at DATETIME      NULL,
    assessed_by      INT           NULL,
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_ubo_structure_dossier FOREIGN KEY (dossier_id) REFERENCES wwft_dossiers(id) ON DELETE CASCADE,
    UNIQUE KEY uq_wwft_ubo_structure_dossier (dossier_id),
    INDEX idx_wwft_ubo_structure_client (client_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wwft_ubo_nodes (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    structure_id     INT           NOT NULL,
    node_id          VARCHAR(100)  NOT NULL,
    type             VARCHAR(20)   NOT NULL,
    name             VARCHAR(255)  NOT NULL,
    identifiers_json JSON          NULL,
    address_json     JSON          NULL,
    nationality      VARCHAR(100)  NULL,
    fin              VARCHAR(100)  NULL,
    date_of_birth    DATE          NULL,
    is_ubo           BOOLEAN       NOT NULL DEFAULT FALSE,
    ownership_pct    DECIMAL(10,4) NULL,
    control_pct      DECIMAL(10,4) NULL,
    control_type     VARCHAR(20)   NULL,
    data_quality     VARCHAR(20)   NOT NULL DEFAULT 'UNVERIFIED',
    legal_basis      VARCHAR(255)  NULL,
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_ubo_nodes_structure FOREIGN KEY (structure_id) REFERENCES wwft_ubo_structure(id) ON DELETE CASCADE,
    INDEX idx_wwft_ubo_nodes_structure (structure_id),
    INDEX idx_wwft_ubo_nodes_is_ubo (is_ubo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wwft_ubo_edges (
    id               INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    structure_id     INT           NOT NULL,
    from_node_id     VARCHAR(100)  NOT NULL,
    to_node_id       VARCHAR(100)  NOT NULL,
    ownership_pct    DECIMAL(10,4) NOT NULL,
    control_pct      DECIMAL(10,4) NOT NULL,
    control_type     VARCHAR(20)   NOT NULL,
    evidence_json    JSON          NULL,
    legal_basis      VARCHAR(255)  NULL,
    created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_wwft_ubo_edges_structure FOREIGN KEY (structure_id) REFERENCES wwft_ubo_structure(id) ON DELETE CASCADE,
    INDEX idx_wwft_ubo_edges_structure (structure_id),
    INDEX idx_wwft_ubo_edges_from_to (from_node_id, to_node_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;