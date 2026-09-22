-- TENANT CORE MIGRATION: 006
-- Domain: Integrations, Source Connections & Ingestion Logs
-- Tables: source_connections, source_mappings, lead_ingestion_logs, integrations
-- Context: Every dedicated tenant database

-- 1. source_connections
CREATE TABLE IF NOT EXISTS source_connections (
    connection_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id        UUID NOT NULL REFERENCES lead_sources(lead_source_id) ON DELETE CASCADE,
    provider         VARCHAR(120) NOT NULL,
    credentials_ref  TEXT,
    configuration    JSONB NOT NULL DEFAULT '{}',
    active           BOOLEAN NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_source_connections_updated_at ON source_connections;
CREATE TRIGGER trg_source_connections_updated_at
    BEFORE UPDATE ON source_connections
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. source_mappings
CREATE TABLE IF NOT EXISTS source_mappings (
    mapping_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id     UUID NOT NULL REFERENCES lead_sources(lead_source_id) ON DELETE CASCADE,
    field_mapping JSONB NOT NULL DEFAULT '{}',
    active        BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_source_mappings_updated_at ON source_mappings;
CREATE TRIGGER trg_source_mappings_updated_at
    BEFORE UPDATE ON source_mappings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. lead_ingestion_logs
CREATE TABLE IF NOT EXISTS lead_ingestion_logs (
    log_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id          UUID REFERENCES lead_sources(lead_source_id) ON DELETE SET NULL,
    external_record_id VARCHAR(300),
    payload            JSONB NOT NULL DEFAULT '{}',
    status             VARCHAR(50) NOT NULL,
    error_message      TEXT,
    processed_at       TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_logs_status ON lead_ingestion_logs (status, created_at DESC);

-- 4. integrations
CREATE TABLE IF NOT EXISTS integrations (
    integration_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider         VARCHAR(120) NOT NULL,
    integration_type VARCHAR(80) NOT NULL,
    credentials_ref  TEXT,
    configuration    JSONB NOT NULL DEFAULT '{}',
    status           VARCHAR(40) NOT NULL DEFAULT 'inactive',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, integration_type)
);

DROP TRIGGER IF EXISTS trg_integrations_updated_at ON integrations;
CREATE TRIGGER trg_integrations_updated_at
    BEFORE UPDATE ON integrations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO schema_migrations (migration_name) VALUES ('006_core_integrations_ingestion')
    ON CONFLICT (migration_name) DO NOTHING;
