-- Meldplicht compleet (art. 16): verdenkingen krijgen een aanleiding en een
-- koppeling naar het onderliggende feit.
--
-- Een melding ontstaat niet alleen uit een ongebruikelijke transactie, maar ook
-- bij een mislukt cliëntenonderzoek of bij beëindiging van de relatie
-- (subjectieve indicator). `trigger` legt die aanleiding vast; de optionele
-- koppelingen verwijzen naar de CDD-fout of bevinding waar de verdenking uit
-- voortkomt, zodat de melding herleidbaar is zonder de meldingsinhoud te
-- dupliceren (dataminimalisatie blijft: de export toont alleen metadata).
ALTER TABLE wwft_suspicions
  ADD COLUMN suspicion_trigger ENUM('unusual_transaction', 'failed_cdd', 'relationship_ended', 'other') NULL AFTER type,
  ADD COLUMN linked_failure_id VARCHAR(120) NULL AFTER suspicion_trigger,
  ADD COLUMN linked_finding_id VARCHAR(120) NULL AFTER linked_failure_id,
  ADD INDEX idx_suspicions_trigger (suspicion_trigger);