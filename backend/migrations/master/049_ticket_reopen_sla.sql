-- MASTER DATABASE MIGRATION: 049
-- Purpose: Reopened tickets get a fresh resolution SLA.
--
-- When a RESOLVED ticket is reopened (by the client or by support) the
-- resolution timer restarts with the priority's normal resolution target from
-- the reopen moment. The first result stays in the activity history.

ALTER TABLE platform_tickets
    ADD COLUMN IF NOT EXISTS reopen_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS reopened_at  TIMESTAMPTZ;
