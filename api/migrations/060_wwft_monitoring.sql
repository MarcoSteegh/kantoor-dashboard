-- Actualisatie en monitoring (Wwft art. 3 lid 10/11; vanaf 2027 AMLR art. 26 lid 2).
--
-- Het cliëntdossier moet actueel worden gehouden en het risicoprofiel voortdurend
-- worden gevolgd. Deze tabel legt de signalen en afwegingen vast die dat
-- aantoonbaar maken: wat is waargenomen, wat is ermee gedaan en door wie. Het
-- daadwerkelijke transactiemonitoringsproces blijft kantoorbeleid; de app legt
-- alleen de signalen en de actualisatiemomenten vast.
--
-- last_review_reason legt vast WAAROM is geactualiseerd, naast de bestaande
-- last_review_date (wanneer). Zonder reden is een actualisatie niet toetsbaar.
CREATE TABLE IF NOT EXISTS wwft_monitoring_signals (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    dossier_id    INT UNSIGNED  NOT NULL,
    signal_date   DATE          NULL,
    type          VARCHAR(120)  NULL,
    description   TEXT          NULL,
    follow_up     VARCHAR(255)  NULL,
    recorded_by   INT UNSIGNED  NULL,
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_monitoring_dossier (dossier_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE wwft_dossiers
  ADD COLUMN last_review_reason TEXT NULL AFTER last_review_date;
