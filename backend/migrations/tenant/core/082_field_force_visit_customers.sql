-- Link each dated visit to the shared customer directory while retaining the
-- visit's customer name/address snapshot for history.
ALTER TABLE field_force_visits
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES field_force_customers(customer_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_field_force_visits_customer_date
  ON field_force_visits(customer_id, planned_date DESC);
