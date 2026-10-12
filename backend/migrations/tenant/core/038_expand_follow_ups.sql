ALTER TABLE follow_ups
  ADD COLUMN IF NOT EXISTS channel VARCHAR(40) NOT NULL DEFAULT 'call',
  ADD COLUMN IF NOT EXISTS priority VARCHAR(20) NOT NULL DEFAULT 'medium';

ALTER TABLE follow_ups
  ALTER COLUMN status SET DEFAULT 'pending';

UPDATE follow_ups
SET status = CASE status
  WHEN 'scheduled' THEN 'pending'
  WHEN 'open' THEN 'pending'
  WHEN 'in progress' THEN 'in_progress'
  ELSE status
END
WHERE status IN ('scheduled', 'open', 'in progress');
