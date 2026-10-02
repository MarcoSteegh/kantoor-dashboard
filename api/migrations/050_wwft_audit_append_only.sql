CREATE TRIGGER wwft_audit_trail_no_update
BEFORE UPDATE ON wwft_audit_trail
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'wwft_audit_trail is append-only';

CREATE TRIGGER wwft_audit_trail_no_delete
BEFORE DELETE ON wwft_audit_trail
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'wwft_audit_trail is append-only';
