-- TENANT CORE MIGRATION: 008
-- Domain: Notification Templates, Notifications, Preferences & Audit Logs
-- Tables: notification_templates, notifications, notification_preferences, audit_logs
-- Context: Every dedicated tenant database

-- 1. notification_templates
CREATE TABLE IF NOT EXISTS notification_templates (
    template_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code          VARCHAR(120) NOT NULL,
    channel       VARCHAR(50) NOT NULL,
    subject       VARCHAR(500),
    body          TEXT NOT NULL,
    variables     JSONB NOT NULL DEFAULT '[]',
    active        BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (code, channel)
);

DROP TRIGGER IF EXISTS trg_notification_templates_updated_at ON notification_templates;
CREATE TRIGGER trg_notification_templates_updated_at
    BEFORE UPDATE ON notification_templates
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. notifications
CREATE TABLE IF NOT EXISTS notifications (
    notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    type            VARCHAR(100) NOT NULL,
    title           VARCHAR(300) NOT NULL,
    message         TEXT NOT NULL,
    entity_type     VARCHAR(100),
    entity_id       UUID,
    read_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, read_at);

-- 3. notification_preferences
CREATE TABLE IF NOT EXISTS notification_preferences (
    preference_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    event_code    VARCHAR(120) NOT NULL,
    channel       VARCHAR(50) NOT NULL,
    enabled       BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, event_code, channel)
);

DROP TRIGGER IF EXISTS trg_notification_preferences_updated_at ON notification_preferences;
CREATE TRIGGER trg_notification_preferences_updated_at
    BEFORE UPDATE ON notification_preferences
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
    audit_log_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID REFERENCES users(user_id) ON DELETE SET NULL,
    action        VARCHAR(120) NOT NULL,
    module        VARCHAR(100),
    entity_type   VARCHAR(100),
    entity_id     UUID,
    old_data      JSONB,
    new_data      JSONB,
    ip_address    INET,
    user_agent    TEXT,
    request_id    VARCHAR(120),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id, created_at DESC);

INSERT INTO schema_migrations (migration_name) VALUES ('008_core_notifications_audit')
    ON CONFLICT (migration_name) DO NOTHING;
