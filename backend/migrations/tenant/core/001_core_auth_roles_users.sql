-- TENANT CORE MIGRATION: 001
-- Domain: Auth, Roles, Users & Security
-- Tables: roles, permissions, role_permissions, users, hierarchy_templates,
--         user_sessions, otp_verifications, user_invitations, login_attempts
-- Context: Every dedicated tenant database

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

-- 1. roles
CREATE TABLE IF NOT EXISTS roles (
    role_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_name        VARCHAR(120) NOT NULL,
    role_code        VARCHAR(100) NOT NULL UNIQUE,
    parent_role_id   UUID REFERENCES roles(role_id) ON DELETE SET NULL,
    hierarchy_level  INTEGER NOT NULL DEFAULT 0 CHECK (hierarchy_level >= 0),
    is_system        BOOLEAN NOT NULL DEFAULT false,
    is_client_admin  BOOLEAN NOT NULL DEFAULT false,
    description      TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_roles_updated_at ON roles;
CREATE TRIGGER trg_roles_updated_at
    BEFORE UPDATE ON roles
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. permissions
CREATE TABLE IF NOT EXISTS permissions (
    permission_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permission_code  VARCHAR(160) NOT NULL UNIQUE,
    module_name      VARCHAR(100) NOT NULL,
    action_name      VARCHAR(50) NOT NULL,
    description      TEXT,
    allowed_scopes   JSONB NOT NULL DEFAULT '["own","team","all"]',
    is_system        BOOLEAN NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (module_name, action_name)
);

-- 3. role_permissions
CREATE TABLE IF NOT EXISTS role_permissions (
    role_permission_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id            UUID NOT NULL REFERENCES roles(role_id) ON DELETE CASCADE,
    permission_id      UUID NOT NULL REFERENCES permissions(permission_id) ON DELETE CASCADE,
    scope              VARCHAR(30) NOT NULL DEFAULT 'own'
        CHECK (scope IN ('own', 'team', 'all')),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions (role_id);

-- 4. users
CREATE TABLE IF NOT EXISTS users (
    user_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id              UUID NOT NULL REFERENCES roles(role_id),
    reports_to_user_id   UUID REFERENCES users(user_id) ON DELETE SET NULL,
    user_name            VARCHAR(160) NOT NULL,
    email                VARCHAR(320) NOT NULL UNIQUE,
    mobile               VARCHAR(40),
    password_hash        TEXT,
    user_status          VARCHAR(30) NOT NULL DEFAULT 'invited'
        CHECK (user_status IN ('active', 'invited', 'suspended', 'disabled')),
    token_version        INTEGER NOT NULL DEFAULT 1,
    two_factor_enabled   BOOLEAN NOT NULL DEFAULT false,
    email_verified_at    TIMESTAMPTZ,
    mobile_verified_at   TIMESTAMPTZ,
    last_login_at        TIMESTAMPTZ,
    locked_until         TIMESTAMPTZ,
    profile              JSONB NOT NULL DEFAULT '{}',
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users (role_id);
CREATE INDEX IF NOT EXISTS idx_users_reports_to ON users (reports_to_user_id);

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. hierarchy_templates
CREATE TABLE IF NOT EXISTS hierarchy_templates (
    template_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(150) NOT NULL UNIQUE,
    structure     JSONB NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_hierarchy_templates_updated_at ON hierarchy_templates;
CREATE TRIGGER trg_hierarchy_templates_updated_at
    BEFORE UPDATE ON hierarchy_templates
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. user_sessions
CREATE TABLE IF NOT EXISTS user_sessions (
    user_session_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    refresh_token_hash  TEXT NOT NULL UNIQUE,
    ip_address          INET,
    user_agent          TEXT,
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id);

-- 7. otp_verifications
CREATE TABLE IF NOT EXISTS otp_verifications (
    otp_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID REFERENCES users(user_id) ON DELETE CASCADE,
    purpose      VARCHAR(60) NOT NULL,
    channel      VARCHAR(30) NOT NULL,
    destination  VARCHAR(320) NOT NULL,
    code_hash    TEXT NOT NULL,
    expires_at   TIMESTAMPTZ NOT NULL,
    consumed_at  TIMESTAMPTZ,
    attempts     INT NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_user ON otp_verifications (user_id);

-- 8. user_invitations
CREATE TABLE IF NOT EXISTS user_invitations (
    invitation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(320) NOT NULL,
    role_id       UUID NOT NULL REFERENCES roles(role_id),
    invited_by    UUID REFERENCES users(user_id) ON DELETE SET NULL,
    token_hash    TEXT NOT NULL UNIQUE,
    expires_at    TIMESTAMPTZ NOT NULL,
    accepted_at   TIMESTAMPTZ,
    status        VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invitations_email ON user_invitations (email);

-- 9. login_attempts
CREATE TABLE IF NOT EXISTS login_attempts (
    login_attempt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email            VARCHAR(320) NOT NULL,
    ip_address       INET,
    user_agent       TEXT,
    success          BOOLEAN NOT NULL,
    failure_reason   VARCHAR(100),
    attempted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_email ON login_attempts (LOWER(email), attempted_at DESC);

INSERT INTO schema_migrations (migration_name) VALUES ('001_core_auth_roles_users')
    ON CONFLICT (migration_name) DO NOTHING;
