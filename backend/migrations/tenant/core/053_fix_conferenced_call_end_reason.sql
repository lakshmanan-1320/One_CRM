-- TENANT CORE MIGRATION: 053
-- Fix calls that were merged into a 3-way conference but were labelled "Transferred to ..." in end_reason

UPDATE calls c
   SET end_reason = REPLACE(c.end_reason, 'Transferred to ', '3-Way Conference with ')
  FROM call_transfers t
 WHERE t.call_id = c.call_id
   AND t.conferenced_at IS NOT NULL
   AND c.end_reason LIKE 'Transferred to %';

INSERT INTO schema_migrations (migration_name) VALUES ('053_fix_conferenced_call_end_reason')
    ON CONFLICT (migration_name) DO NOTHING;

