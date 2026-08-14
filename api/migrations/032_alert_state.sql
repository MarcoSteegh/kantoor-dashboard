-- 032_alert_state.sql
-- Push-alerting: onthoudt per alertcode of deze actief is en wanneer de
-- laatste melding is verstuurd. Zo meldt de geplande alert-controle alleen
-- bij statusveranderingen (nieuw of hersteld) en niet bij elke run.
CREATE TABLE IF NOT EXISTS alert_state (
    code          VARCHAR(64)  NOT NULL PRIMARY KEY,
    severity      VARCHAR(16)  NOT NULL DEFAULT 'warning',
    active        TINYINT(1)   NOT NULL DEFAULT 0,
    last_change_at DATETIME    NOT NULL,
    notified_at   DATETIME     NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
