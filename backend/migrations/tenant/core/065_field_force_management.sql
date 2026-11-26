-- Field Force Management core data. Data is retained when the optional module
-- is disabled; the API entitlement middleware controls visibility and access.

CREATE TABLE IF NOT EXISTS field_force_teams (
  team_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(140) NOT NULL,
  description TEXT,
  created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_field_force_teams_name ON field_force_teams (LOWER(name));

CREATE TABLE IF NOT EXISTS field_force_team_members (
  team_id UUID NOT NULL REFERENCES field_force_teams(team_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_field_force_team_members_user ON field_force_team_members(user_id);

CREATE TABLE IF NOT EXISTS field_force_locations (
  location_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  latitude NUMERIC(10,7) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude NUMERIC(10,7) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m NUMERIC(8,2),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_force_locations_user_time ON field_force_locations(user_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_field_force_locations_time ON field_force_locations(recorded_at DESC);

CREATE TABLE IF NOT EXISTS field_force_visits (
  visit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  customer_name VARCHAR(180) NOT NULL,
  customer_address TEXT,
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  check_in_latitude NUMERIC(10,7),
  check_in_longitude NUMERIC(10,7),
  outcome VARCHAR(80),
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_progress','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_force_visits_user_time ON field_force_visits(user_id, check_in_at DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS field_force_routes (
  route_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(180) NOT NULL,
  assigned_to UUID REFERENCES users(user_id) ON DELETE SET NULL,
  planned_date DATE NOT NULL,
  stops JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_progress','completed','cancelled')),
  created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_force_routes_assignee_date ON field_force_routes(assigned_to, planned_date DESC);

CREATE TABLE IF NOT EXISTS field_force_attendance (
  attendance_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  check_in_latitude NUMERIC(10,7),
  check_in_longitude NUMERIC(10,7),
  check_out_at TIMESTAMPTZ,
  check_out_latitude NUMERIC(10,7),
  check_out_longitude NUMERIC(10,7),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, attendance_date)
);
CREATE INDEX IF NOT EXISTS idx_field_force_attendance_date ON field_force_attendance(attendance_date DESC, user_id);

CREATE TABLE IF NOT EXISTS field_force_expenses (
  expense_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category VARCHAR(100) NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  notes TEXT,
  receipt_url TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_field_force_expenses_user_date ON field_force_expenses(user_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_field_force_expenses_status ON field_force_expenses(status, created_at DESC);

CREATE TABLE IF NOT EXISTS field_force_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO field_force_settings(setting_key, setting_value)
VALUES
  ('general', '{"locationCaptureIntervalSeconds":30,"geofenceRadiusMeters":150,"requireVisitCheckInLocation":true}'::jsonb),
  ('expense_categories', '["Travel","Meals","Lodging","Fuel","Other"]'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
