-- MASTER DATABASE MIGRATION: 001
-- Table: platform_users
-- Context: Unified_CRM (Master Database only)
-- Note: No RLS. Physical isolation is at the database level.

CREATE TABLE IF NOT EXISTS schema_migrations (
    migration_id    SERIAL PRIMARY KEY,
    migration_name  VARCHAR(255) NOT NULL UNIQUE,
    applied_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END $$;

CREATE TABLE IF NOT EXISTS platform_users (
    platform_user_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_user_name  VARCHAR(160) NOT NULL,
    platform_user_email VARCHAR(320) NOT NULL UNIQUE,
    password_hash       TEXT NOT NULL,
    platform_user_status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (platform_user_status IN ('active', 'inactive', 'suspended')),
    token_version       INTEGER NOT NULL DEFAULT 1,
    two_factor_enabled  BOOLEAN NOT NULL DEFAULT false,
    reports_to_id       UUID REFERENCES platform_users(platform_user_id) ON DELETE SET NULL,
    last_login_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_users_email_lower
    ON platform_users (LOWER(platform_user_email));

CREATE INDEX IF NOT EXISTS idx_platform_users_reports_to
    ON platform_users (reports_to_id);

CREATE TRIGGER trg_platform_users_updated_at
    BEFORE UPDATE ON platform_users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Seed default Super Admin user (admin@crmplatform.com / ChangeMe123!)
INSERT INTO platform_users (
    platform_user_name,
    platform_user_email,
    password_hash,
    platform_user_status
) VALUES (
    'Super Admin',
    'admin@crmplatform.com',
    '$2a$10$cCf0F63BjTbIPoE.YR44VO4EaBPvk2t1sL0abEUxS7/pe0Tfo7jqq',
    'active'
) ON CONFLICT (platform_user_email) DO NOTHING;

INSERT INTO schema_migrations (migration_name) VALUES ('001_create_platform_users')
    ON CONFLICT (migration_name) DO NOTHING;
