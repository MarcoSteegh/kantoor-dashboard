-- Planningstatus 'wacht' (Wacht op klant) toevoegen aan de status ENUM.
ALTER TABLE planning_items
    MODIFY COLUMN status ENUM('open','bezig','concept','wacht','gereed') NOT NULL DEFAULT 'open';
