-- Store the verified shop/customer location for map directions from visits.
ALTER TABLE field_force_customers
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(10,7);

ALTER TABLE field_force_customers
  DROP CONSTRAINT IF EXISTS field_force_customers_location_pair_check;

ALTER TABLE field_force_customers
  ADD CONSTRAINT field_force_customers_location_pair_check
  CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL));
