-- TENANT CORE MIGRATION: 005
-- Domain: Activities, Tasks, Follow-ups, Notes, Documents, Tags & Communications
-- Tables: activities, tasks, follow_ups, notes, documents, tags, contact_tags,
--         lead_tags, calls, meetings, meeting_attendees, emails, messages
-- Context: Every dedicated tenant database

-- 1. activities
CREATE TABLE IF NOT EXISTS activities (
    activity_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    entity_type   VARCHAR(100) NOT NULL,
    entity_id     UUID NOT NULL,
    activity_type VARCHAR(80) NOT NULL,
    subject       VARCHAR(240),
    description   TEXT,
    activity_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata      JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activities_entity ON activities (entity_type, entity_id, activity_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_owner ON activities (owner_user_id);

-- 2. tasks
CREATE TABLE IF NOT EXISTS tasks (
    task_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assigned_to  UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_by   UUID REFERENCES users(user_id) ON DELETE SET NULL,
    entity_type  VARCHAR(100),
    entity_id    UUID,
    title        VARCHAR(240) NOT NULL,
    description  TEXT,
    status       VARCHAR(50) NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
    priority     VARCHAR(30) NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    start_date   DATE,
    due_at       TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    metadata     JSONB NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks (assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks (due_at) WHERE status != 'completed';

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON tasks;
CREATE TRIGGER trg_tasks_updated_at
    BEFORE UPDATE ON tasks
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. follow_ups
CREATE TABLE IF NOT EXISTS follow_ups (
    follow_up_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    entity_type   VARCHAR(100) NOT NULL,
    entity_id     UUID NOT NULL,
    scheduled_at  TIMESTAMPTZ NOT NULL,
    status        VARCHAR(50) NOT NULL DEFAULT 'scheduled',
    notes         TEXT,
    completed_at  TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_follow_ups_entity ON follow_ups (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_owner ON follow_ups (owner_user_id, scheduled_at);

-- 4. notes
CREATE TABLE IF NOT EXISTS notes (
    note_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by  UUID REFERENCES users(user_id) ON DELETE SET NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id   UUID NOT NULL,
    body        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notes_entity ON notes (entity_type, entity_id);

DROP TRIGGER IF EXISTS trg_notes_updated_at ON notes;
CREATE TRIGGER trg_notes_updated_at
    BEFORE UPDATE ON notes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. documents
CREATE TABLE IF NOT EXISTS documents (
    document_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploaded_by   UUID REFERENCES users(user_id) ON DELETE SET NULL,
    entity_type   VARCHAR(100),
    entity_id     UUID,
    original_name VARCHAR(300) NOT NULL,
    object_key    TEXT NOT NULL,
    bucket_name   VARCHAR(200),
    mime_type     VARCHAR(150),
    size_bytes    BIGINT,
    checksum      VARCHAR(128),
    metadata      JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_entity ON documents (entity_type, entity_id);

-- 6. tags
CREATE TABLE IF NOT EXISTS tags (
    tag_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. contact_tags
CREATE TABLE IF NOT EXISTS contact_tags (
    contact_id UUID NOT NULL REFERENCES contacts(contact_id) ON DELETE CASCADE,
    tag_id     UUID NOT NULL REFERENCES tags(tag_id) ON DELETE CASCADE,
    PRIMARY KEY (contact_id, tag_id)
);

-- 8. lead_tags
CREATE TABLE IF NOT EXISTS lead_tags (
    lead_id UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
    tag_id  UUID NOT NULL REFERENCES tags(tag_id) ON DELETE CASCADE,
    PRIMARY KEY (lead_id, tag_id)
);

-- 9. calls
CREATE TABLE IF NOT EXISTS calls (
    call_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID REFERENCES users(user_id) ON DELETE SET NULL,
    contact_id           UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    lead_id              UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
    entity_type          VARCHAR(100),
    entity_id            UUID,
    direction            VARCHAR(30) NOT NULL,
    duration_seconds     INT,
    outcome              VARCHAR(120),
    notes                TEXT,
    follow_up_at         TIMESTAMPTZ,
    started_at           TIMESTAMPTZ,
    ended_at             TIMESTAMPTZ,
    recording_object_key TEXT,
    metadata             JSONB NOT NULL DEFAULT '{}',
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calls_user ON calls (user_id);
CREATE INDEX IF NOT EXISTS idx_calls_contact ON calls (contact_id);

-- 10. meetings
CREATE TABLE IF NOT EXISTS meetings (
    meeting_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by  UUID REFERENCES users(user_id) ON DELETE SET NULL,
    title       VARCHAR(240) NOT NULL,
    description TEXT,
    start_at    TIMESTAMPTZ NOT NULL,
    end_at      TIMESTAMPTZ NOT NULL,
    location    TEXT,
    video_url   TEXT,
    status      VARCHAR(50) NOT NULL DEFAULT 'scheduled',
    notes       TEXT,
    metadata    JSONB NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_at > start_at)
);

DROP TRIGGER IF EXISTS trg_meetings_updated_at ON meetings;
CREATE TRIGGER trg_meetings_updated_at
    BEFORE UPDATE ON meetings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 11. meeting_attendees
CREATE TABLE IF NOT EXISTS meeting_attendees (
    attendee_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_id      UUID NOT NULL REFERENCES meetings(meeting_id) ON DELETE CASCADE,
    user_id         UUID REFERENCES users(user_id) ON DELETE CASCADE,
    contact_id      UUID REFERENCES contacts(contact_id) ON DELETE CASCADE,
    response_status VARCHAR(40) NOT NULL DEFAULT 'pending',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (user_id IS NOT NULL OR contact_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_meeting_attendees_meeting ON meeting_attendees (meeting_id);

-- 12. emails
CREATE TABLE IF NOT EXISTS emails (
    email_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID REFERENCES users(user_id) ON DELETE SET NULL,
    contact_id          UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    lead_id             UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
    direction           VARCHAR(30) NOT NULL,
    from_address        VARCHAR(320),
    to_addresses        JSONB NOT NULL DEFAULT '[]',
    cc_addresses        JSONB NOT NULL DEFAULT '[]',
    subject             VARCHAR(500),
    body                TEXT,
    external_message_id VARCHAR(300),
    sent_at             TIMESTAMPTZ,
    metadata            JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emails_contact ON emails (contact_id);
CREATE INDEX IF NOT EXISTS idx_emails_lead ON emails (lead_id);

-- 13. messages
CREATE TABLE IF NOT EXISTS messages (
    message_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID REFERENCES users(user_id) ON DELETE SET NULL,
    contact_id          UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    lead_id             UUID REFERENCES leads(lead_id) ON DELETE SET NULL,
    channel             VARCHAR(50) NOT NULL,
    direction           VARCHAR(30) NOT NULL,
    sender              VARCHAR(320),
    recipient           VARCHAR(320),
    body                TEXT,
    external_message_id VARCHAR(300),
    sent_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata            JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_messages_contact ON messages (contact_id);

INSERT INTO schema_migrations (migration_name) VALUES ('005_core_activities_tasks_communications')
    ON CONFLICT (migration_name) DO NOTHING;
