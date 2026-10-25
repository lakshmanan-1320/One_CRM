CREATE TABLE IF NOT EXISTS meeting_records (
  meeting_record_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zoom_meeting_id VARCHAR(40) NOT NULL UNIQUE,
  lead_id UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
  assigned_to UUID REFERENCES users(user_id) ON DELETE SET NULL,
  lead_email VARCHAR(320),
  topic VARCHAR(200) NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  duration INTEGER NOT NULL CHECK (duration BETWEEN 1 AND 1440),
  join_url TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meeting_records_start_time ON meeting_records(start_time DESC);
