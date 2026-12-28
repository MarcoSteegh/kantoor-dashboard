-- 076_btw_types_and_regime.sql
-- BTW-maand- en jaaraangifte types + BTW-regime per klant.
-- Default regime 'quarter' voor bestaande klanten (bevestigd).

ALTER TABLE planning_items MODIFY COLUMN type ENUM(
  'jaarrekening','deponering','ib','vpb',
  'btw_q1','btw_q2','btw_q3','btw_q4',
  'btw_m01','btw_m02','btw_m03','btw_m04','btw_m05','btw_m06',
  'btw_m07','btw_m08','btw_m09','btw_m10','btw_m11','btw_m12',
  'btw_jaar'
) NOT NULL;

ALTER TABLE clients
  ADD COLUMN btw_regime ENUM('none','month','quarter','year') NOT NULL DEFAULT 'quarter';

INSERT INTO db_version (version, name) VALUES (76, '076_btw_types_and_regime.sql');
