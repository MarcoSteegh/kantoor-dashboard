-- Explicit relationship lifecycle dates; never derive these from dossier status.
ALTER TABLE wwft_dossiers
  ADD COLUMN relationship_ended_at DATE NULL AFTER next_review_date;

ALTER TABLE wwft_dossiers
  ADD COLUMN relationship_refused_at DATE NULL AFTER relationship_ended_at;