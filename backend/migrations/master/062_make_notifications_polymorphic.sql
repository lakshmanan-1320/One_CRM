-- backend/migrations/master/062_make_notifications_polymorphic.sql
-- Enables polymorphic in-app notifications across all CRM modules (Tickets, Calling, SMS, etc.)
-- Preserves 100% backward compatibility for existing ticket notifications.

-- 1. Make ticket fields nullable so non-ticket notifications (calling, sms) can omit them
ALTER TABLE platform_notifications
    ALTER COLUMN ticket_id DROP NOT NULL,
    ALTER COLUMN ticket_number DROP NOT NULL;

-- 2. Add polymorphic routing and module context columns
ALTER TABLE platform_notifications
    ADD COLUMN IF NOT EXISTS module VARCHAR(50) NOT NULL DEFAULT 'tickets',
    ADD COLUMN IF NOT EXISTS action_url VARCHAR(500) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS entity_type VARCHAR(100) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS entity_id UUID DEFAULT NULL;

-- 3. Add performance index for module-specific filtering
CREATE INDEX IF NOT EXISTS idx_platform_notifications_module
    ON platform_notifications (module, recipient_type, recipient_id, is_read);

-- 4. Register Migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('062_make_notifications_polymorphic')
ON CONFLICT (migration_name) DO NOTHING;

