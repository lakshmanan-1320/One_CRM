-- TENANT CORE MIGRATION: 050
-- Domain: What happened on each phone call (TCN) - a step-by-step timeline,
--         who ended it, and the phone network's reason code.
-- Context: Every dedicated tenant database

-- Phone network reason code (SIP), e.g. 486 = busy, 404 = invalid number.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS sip_code     INTEGER;
-- Total seconds the customer spent on hold.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS hold_seconds INTEGER NOT NULL DEFAULT 0;
-- When the current hold started (NULL when not on hold).
ALTER TABLE calls ADD COLUMN IF NOT EXISTS hold_started_at TIMESTAMPTZ;
-- Last time the softphone reported on this call; used to close abandoned calls.
ALTER TABLE calls ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ;

-- One row per step: dialing, ringing, answered, on_hold, resumed, transfer_*,
-- ended, provider_result, recording_saved, closed_by_system ...
CREATE TABLE IF NOT EXISTS call_events (
    event_id    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    call_id     UUID        NOT NULL REFERENCES calls(call_id) ON DELETE CASCADE,
    event_type  VARCHAR(40) NOT NULL,
    -- app = the agent's softphone, tcn = TCN's webhook, system = server jobs
    source      VARCHAR(10) NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'tcn', 'system')),
    detail      JSONB       NOT NULL DEFAULT '{}'::jsonb,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_call_events_call ON call_events (call_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_calls_open_tcn ON calls (provider, call_status)
    WHERE ended_at IS NULL;

INSERT INTO schema_migrations (migration_name) VALUES ('050_add_call_events')
    ON CONFLICT (migration_name) DO NOTHING;
