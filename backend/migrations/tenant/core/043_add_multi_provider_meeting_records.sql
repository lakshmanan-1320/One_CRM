ALTER TABLE meeting_records ALTER COLUMN zoom_meeting_id DROP NOT NULL;
ALTER TABLE meeting_records ADD COLUMN IF NOT EXISTS provider_code VARCHAR(40) NOT NULL DEFAULT 'zoom';
ALTER TABLE meeting_records ADD COLUMN IF NOT EXISTS provider_meeting_id VARCHAR(200);

UPDATE meeting_records SET provider_meeting_id=zoom_meeting_id WHERE provider_meeting_id IS NULL;

DO $$
DECLARE constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name FROM pg_constraint
  WHERE conrelid='meeting_records'::regclass AND contype='u'
    AND pg_get_constraintdef(oid)='UNIQUE (zoom_meeting_id)';
  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE meeting_records DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_records_provider_meeting
  ON meeting_records(provider_code, provider_meeting_id) WHERE provider_meeting_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_meeting_records_provider ON meeting_records(provider_code, start_time DESC);
