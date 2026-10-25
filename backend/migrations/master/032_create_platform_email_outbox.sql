-- MASTER DATABASE MIGRATION: 032
-- Purpose: Transactional email outbox for ticket notifications.
--
-- Rows are inserted in the SAME transaction as the ticket change that caused
-- them, so a committed ticket change always has its email rows and a rolled
-- back change never does. A background worker delivers PENDING rows.
--
-- Delivery guarantee: AT-LEAST-ONCE to the SMTP server. dedupe_key prevents
-- duplicate rows for the same business event; a crash after SMTP accepted a
-- message but before the row is marked SENT can cause one resend (same
-- Message-ID header, so most mail clients collapse it).

CREATE TABLE IF NOT EXISTS platform_email_outbox (
    email_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type       VARCHAR(60)  NOT NULL,
    event_id         VARCHAR(200) NOT NULL,              -- stable business event id
    dedupe_key       VARCHAR(500) NOT NULL UNIQUE,       -- event_type + event_id + recipient
    ticket_id        UUID REFERENCES platform_tickets(ticket_id) ON DELETE SET NULL,
    tenant_id        UUID,
    recipient_type   VARCHAR(20)  NOT NULL
        CHECK (recipient_type IN ('platform_user', 'tenant_user')),
    recipient_id     UUID,
    to_email         VARCHAR(320) NOT NULL,              -- intended recipient
    delivered_to     VARCHAR(320),                       -- actual RCPT (differs when dev-redirected)
    subject          VARCHAR(300) NOT NULL,
    template         VARCHAR(60)  NOT NULL,
    payload          JSONB        NOT NULL DEFAULT '{}'::jsonb,
    env_tag          VARCHAR(60)  NOT NULL,              -- only a worker with the same tag may send
    status           VARCHAR(20)  NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'SENDING', 'SENT', 'FAILED', 'SUPPRESSED', 'EXPIRED')),
    status_reason    VARCHAR(120),
    attempts         INTEGER      NOT NULL DEFAULT 0,
    max_attempts     INTEGER      NOT NULL DEFAULT 5,
    next_attempt_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    locked_by        VARCHAR(120),
    locked_until     TIMESTAMPTZ,
    last_error       TEXT,
    smtp_message_id  VARCHAR(300),
    sent_at          TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Worker claim / stale-lock recovery scans
CREATE INDEX IF NOT EXISTS idx_email_outbox_due
    ON platform_email_outbox (next_attempt_at)
    WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_email_outbox_sending_lock
    ON platform_email_outbox (locked_until)
    WHERE status = 'SENDING';

CREATE INDEX IF NOT EXISTS idx_email_outbox_ticket
    ON platform_email_outbox (ticket_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_platform_email_outbox_updated_at ON platform_email_outbox;
CREATE TRIGGER trg_platform_email_outbox_updated_at
    BEFORE UPDATE ON platform_email_outbox
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Designated recipients for unassigned client replies (email only).
-- When no member of a department is designated, active Super Admins are emailed.
ALTER TABLE platform_department_members
    ADD COLUMN IF NOT EXISTS receives_unassigned_alerts BOOLEAN NOT NULL DEFAULT false;
