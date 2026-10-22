-- 071_task_reject_return.sql: taak weigeren/teruggeven workflow
-- Voegt kolommen toe voor taak weigeren en teruggeven aan maker
ALTER TABLE tasks
  ADD COLUMN created_by INT NULL,
  ADD COLUMN rejected_at TIMESTAMP NULL,
  ADD COLUMN rejected_by INT NULL,
  ADD COLUMN rejection_reason VARCHAR(500) NULL,
  ADD COLUMN original_assignee INT NULL;

-- Stel created_by in op user_id voor bestaande taken (redelijke default)
UPDATE tasks SET created_by = user_id WHERE created_by IS NULL;

-- Index voor query's op rejected tasks
CREATE INDEX idx_tasks_rejected ON tasks (rejected_at);
CREATE INDEX idx_tasks_created_by ON tasks (created_by);

-- Foreign keys (optioneel, afhankelijk van constraints)
-- ALTER TABLE tasks ADD CONSTRAINT fk_tasks_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
-- ALTER TABLE tasks ADD CONSTRAINT fk_tasks_rejected_by FOREIGN KEY (rejected_by) REFERENCES users(id) ON DELETE SET NULL;
-- ALTER TABLE tasks ADD CONSTRAINT fk_tasks_original_assignee FOREIGN KEY (original_assignee) REFERENCES users(id) ON DELETE SET NULL;

INSERT INTO db_version (version, name) VALUES (71, '071_task_reject_return.sql');