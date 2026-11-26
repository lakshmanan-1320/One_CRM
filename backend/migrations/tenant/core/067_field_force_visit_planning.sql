-- Fields needed to assign and review individual customer visits.
ALTER TABLE field_force_visits
  ADD COLUMN IF NOT EXISTS planned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS visit_order INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS contact_name VARCHAR(180),
  ADD COLUMN IF NOT EXISTS follow_up_date DATE,
  ADD COLUMN IF NOT EXISTS check_in_accuracy_m NUMERIC(8,2),
  ADD COLUMN IF NOT EXISTS check_out_latitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS check_out_longitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS check_out_accuracy_m NUMERIC(8,2);

CREATE INDEX IF NOT EXISTS idx_field_force_visits_planned_route
  ON field_force_visits(user_id, planned_date, visit_order);
