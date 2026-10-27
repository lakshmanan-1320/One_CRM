-- MASTER DATABASE MIGRATION: 050
-- Purpose: Respect an admin override assignment.
--
-- When a manager / Super Admin deliberately assigns a ticket to someone who is
-- off shift ("Assign anyway (admin override)"), automatic shift handover must
-- not move it away again. The flag is set only by an override assignment and
-- cleared by any other assignment (round robin, normal reassign, handover).

ALTER TABLE platform_tickets
    ADD COLUMN IF NOT EXISTS assignment_override BOOLEAN NOT NULL DEFAULT false;
