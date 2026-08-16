-- 033_remove_task_comments.sql
-- Taakopmerkingen verwijderd uit de app (1.13.0); tabel opruimen op bestaande installaties.

DROP TABLE IF EXISTS task_comments;
