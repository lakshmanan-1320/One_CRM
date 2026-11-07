-- Tenant Migration 051: Integration Connections, Polling Sync State, and Lead Consents (Release 2)
-- Additive & idempotent.

-- 1. Create integration_connections table for OAuth and external accounts
CREATE TABLE IF NOT EXISTS integration_connections (
    connection_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    integration_id              UUID NOT NULL REFERENCES integrations(integration_id) ON DELETE CASCADE,
    external_account_id         VARCHAR(255) NOT NULL,
    external_account_name       VARCHAR(255),
    scopes                      TEXT[] NOT NULL DEFAULT '{}',
    access_token_ciphertext     TEXT,
    access_token_iv             VARCHAR(60),
    access_token_tag            VARCHAR(60),
    access_token_key_version    VARCHAR(20) DEFAULT 'v1',
    refresh_token_ciphertext    TEXT,
    refresh_token_iv            VARCHAR(60),
    refresh_token_tag           VARCHAR(60),
    refresh_token_key_version   VARCHAR(20) DEFAULT 'v1',
    token_expires_at            TIMESTAMPTZ,
    status                      VARCHAR(50) NOT NULL DEFAULT 'connected',
    last_refreshed_at           TIMESTAMPTZ,
    last_error                  TEXT,
    metadata                    JSONB NOT NULL DEFAULT '{}',
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_integration_connection_account UNIQUE (integration_id, external_account_id)
);

CREATE INDEX IF NOT EXISTS idx_integration_connections_lookup ON integration_connections (integration_id, status);

-- 2. Create integration_sync_state table for scheduled polling jobs
CREATE TABLE IF NOT EXISTS integration_sync_state (
    sync_id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    integration_id              UUID NOT NULL REFERENCES integrations(integration_id) ON DELETE CASCADE UNIQUE,
    cursor_value                TEXT,
    last_polled_at              TIMESTAMPTZ,
    next_poll_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    poll_interval_seconds       INTEGER NOT NULL DEFAULT 300,
    consecutive_failures        INTEGER NOT NULL DEFAULT 0,
    lock_holder                 VARCHAR(100),
    locked_until                TIMESTAMPTZ,
    last_error                  TEXT,
    metadata                    JSONB NOT NULL DEFAULT '{}',
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_integration_sync_scheduler ON integration_sync_state (next_poll_at, locked_until);

-- 3. Create lead_consents table
CREATE TABLE IF NOT EXISTS lead_consents (
    consent_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id                     UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
    integration_id              UUID REFERENCES integrations(integration_id) ON DELETE SET NULL,
    consent_text                TEXT NOT NULL,
    consent_given_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source                      VARCHAR(100) NOT NULL,
    metadata                    JSONB NOT NULL DEFAULT '{}',
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_consents_lead ON lead_consents (lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_consents_integration ON lead_consents (integration_id);

-- 4. Extend leads table with consent fields
ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS consent_text TEXT,
    ADD COLUMN IF NOT EXISTS consent_given_at TIMESTAMPTZ;

-- 5. Extend integration_events table
ALTER TABLE integration_events
    ADD COLUMN IF NOT EXISTS provider_event_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS provider_payload_hash VARCHAR(128);

CREATE INDEX IF NOT EXISTS idx_integration_events_provider_event ON integration_events (integration_id, provider_event_id);

-- 6. Record schema migration
INSERT INTO schema_migrations (migration_name)
VALUES ('051_create_integration_connections_and_sync')
ON CONFLICT (migration_name) DO NOTHING;
