-- Store reverse-geocoded place labels alongside attendance GPS coordinates.
ALTER TABLE field_force_attendance
  ADD COLUMN IF NOT EXISTS check_in_location_name TEXT,
  ADD COLUMN IF NOT EXISTS check_out_location_name TEXT;
