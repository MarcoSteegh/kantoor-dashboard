-- Planningstatus Concept toevoegen aan de status ENUM.
-- Eerder opgeslagen 'concept' werd door MySQL getrunct naar '' (lege string).
ALTER TABLE planning_items
    MODIFY COLUMN status ENUM('open','bezig','concept','gereed') NOT NULL DEFAULT 'open';

-- Herstel getrunceerde waarden naar een geldige default.
UPDATE planning_items SET status = 'open' WHERE status NOT IN ('open','bezig','concept','gereed');
