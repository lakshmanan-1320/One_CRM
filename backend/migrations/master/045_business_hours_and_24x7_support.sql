-- MASTER DATABASE MIGRATION: 045
-- Purpose: 24/7 support on top of shifts + departments.
--
--   Support hours (business-hours calendars) decide when the SLA clock runs and
--   are chosen per department. Shifts keep deciding who is on duty.
--
-- Backward compatibility: "Standard Business Hours" is seeded from the shift the
-- SLA engine uses today (the newest active shift) and becomes the default, so
-- nothing changes until a department is switched to another calendar.

CREATE TABLE IF NOT EXISTS platform_business_hours (
    business_hours_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(120) NOT NULL,
    timezone          VARCHAR(64)  NOT NULL DEFAULT 'Asia/Kolkata',
    is_24x7           BOOLEAN      NOT NULL DEFAULT false,
    -- [{ "day": "monday", "start": "09:00", "end": "18:00" }, ...]
    -- end <= start means the range runs past midnight into the next day.
    schedule          JSONB        NOT NULL DEFAULT '[]'::jsonb,
    -- ["2026-01-26", ...] local dates (in `timezone`) with no working time.
    holidays          JSONB        NOT NULL DEFAULT '[]'::jsonb,
    is_default        BOOLEAN      NOT NULL DEFAULT false,
    is_active         BOOLEAN      NOT NULL DEFAULT true,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_business_hours_schedule CHECK (is_24x7 OR jsonb_array_length(schedule) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_business_hours_default
    ON platform_business_hours (is_default) WHERE is_default;

CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_business_hours_name
    ON platform_business_hours (LOWER(name));

DROP TRIGGER IF EXISTS trg_platform_business_hours_updated_at ON platform_business_hours;
CREATE TRIGGER trg_platform_business_hours_updated_at
    BEFORE UPDATE ON platform_business_hours
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Seed the default calendar from the shift the SLA engine currently uses.
INSERT INTO platform_business_hours (name, timezone, is_24x7, schedule, is_default)
SELECT
    'Standard Business Hours',
    COALESCE(s.timezone, 'Asia/Kolkata'),
    false,
    COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
                'day', LOWER(d.value),
                'start', to_char(s.start_time, 'HH24:MI'),
                'end', to_char(s.end_time, 'HH24:MI')))
       FROM jsonb_array_elements_text(s.working_days) AS d(value)),
      '[]'::jsonb
    ),
    true
FROM (SELECT 1) one
LEFT JOIN LATERAL (
    SELECT timezone, start_time, end_time, working_days
    FROM platform_shifts WHERE is_active = true
    ORDER BY created_at DESC LIMIT 1
) s ON true
WHERE NOT EXISTS (SELECT 1 FROM platform_business_hours WHERE is_default)
  AND s.start_time IS NOT NULL
  AND jsonb_array_length(COALESCE(s.working_days, '[]'::jsonb)) > 0;

-- No active shift: same fallback the SLA engine used (Mon–Fri 09:00–18:00 IST).
INSERT INTO platform_business_hours (name, timezone, is_24x7, schedule, is_default)
SELECT 'Standard Business Hours', 'Asia/Kolkata', false,
       '[{"day":"monday","start":"09:00","end":"18:00"},
         {"day":"tuesday","start":"09:00","end":"18:00"},
         {"day":"wednesday","start":"09:00","end":"18:00"},
         {"day":"thursday","start":"09:00","end":"18:00"},
         {"day":"friday","start":"09:00","end":"18:00"}]'::jsonb,
       true
WHERE NOT EXISTS (SELECT 1 FROM platform_business_hours WHERE is_default);

INSERT INTO platform_business_hours (name, timezone, is_24x7, schedule, is_default)
SELECT '24×7 Support', 'Asia/Kolkata', true, '[]'::jsonb, false
WHERE NOT EXISTS (SELECT 1 FROM platform_business_hours WHERE is_24x7);

-- Departments: support hours + shift handover policy.
ALTER TABLE platform_departments
    ADD COLUMN IF NOT EXISTS business_hours_id UUID
        REFERENCES platform_business_hours(business_hours_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS handover_policy VARCHAR(20) NOT NULL DEFAULT 'NONE',
    ADD COLUMN IF NOT EXISTS handover_grace_minutes INTEGER NOT NULL DEFAULT 15;

ALTER TABLE platform_departments DROP CONSTRAINT IF EXISTS chk_departments_handover_policy;
ALTER TABLE platform_departments ADD CONSTRAINT chk_departments_handover_policy
    CHECK (handover_policy IN ('NONE', 'URGENT_HIGH', 'ALL_OPEN'));
ALTER TABLE platform_departments DROP CONSTRAINT IF EXISTS chk_departments_handover_grace;
ALTER TABLE platform_departments ADD CONSTRAINT chk_departments_handover_grace
    CHECK (handover_grace_minutes BETWEEN 0 AND 240);

-- Tickets: calendar snapshot (deadlines never move when a calendar/policy is
-- edited later), precise at-risk moments, and handover alert de-duplication.
ALTER TABLE platform_tickets
    ADD COLUMN IF NOT EXISTS sla_calendar JSONB,
    ADD COLUMN IF NOT EXISTS first_response_at_risk_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS resolution_at_risk_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS handover_alerted_assignee UUID;

CREATE INDEX IF NOT EXISTS idx_platform_tickets_handover_scan
    ON platform_tickets (department_id, status)
    WHERE assigned_to IS NOT NULL AND status IN ('OPEN', 'IN_PROGRESS');
