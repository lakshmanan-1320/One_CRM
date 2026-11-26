-- Keep administrative activation separate from the visit workflow status.
ALTER TABLE field_force_visits
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
