-- TENANT CORE MIGRATION: 002
-- Domain: Pipelines, Custom Fields & Workflows
-- Tables: industry_presets, field_definitions, pipeline_definitions,
--         pipeline_stages, workflow_definitions, workflow_versions, workflow_actions
-- Context: Every dedicated tenant database

-- 1. industry_presets
CREATE TABLE IF NOT EXISTS industry_presets (
    preset_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code               VARCHAR(100) NOT NULL UNIQUE,
    name               VARCHAR(150) NOT NULL,
    description        TEXT,
    default_modules    JSONB NOT NULL DEFAULT '[]',
    default_fields     JSONB NOT NULL DEFAULT '[]',
    default_pipelines  JSONB NOT NULL DEFAULT '[]',
    default_settings   JSONB NOT NULL DEFAULT '{}',
    active             BOOLEAN NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_industry_presets_updated_at ON industry_presets;
CREATE TRIGGER trg_industry_presets_updated_at
    BEFORE UPDATE ON industry_presets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. field_definitions
CREATE TABLE IF NOT EXISTS field_definitions (
    field_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_code        VARCHAR(100) NOT NULL,
    entity_type        VARCHAR(100) NOT NULL,
    field_key          VARCHAR(120) NOT NULL,
    label              VARCHAR(160) NOT NULL,
    field_type         VARCHAR(40) NOT NULL,
    required           BOOLEAN NOT NULL DEFAULT false,
    searchable         BOOLEAN NOT NULL DEFAULT false,
    filterable         BOOLEAN NOT NULL DEFAULT false,
    sortable           BOOLEAN NOT NULL DEFAULT false,
    display_order      INTEGER NOT NULL DEFAULT 0,
    default_value      JSONB,
    validation_rules   JSONB NOT NULL DEFAULT '{}',
    options            JSONB NOT NULL DEFAULT '[]',
    visibility_rules   JSONB NOT NULL DEFAULT '{}',
    active             BOOLEAN NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (entity_type, field_key)
);

CREATE INDEX IF NOT EXISTS idx_field_definitions_entity ON field_definitions (entity_type);

DROP TRIGGER IF EXISTS trg_field_definitions_updated_at ON field_definitions;
CREATE TRIGGER trg_field_definitions_updated_at
    BEFORE UPDATE ON field_definitions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. pipeline_definitions
CREATE TABLE IF NOT EXISTS pipeline_definitions (
    pipeline_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_code        VARCHAR(100) NOT NULL DEFAULT 'sales',
    name               VARCHAR(150) NOT NULL,
    description        TEXT,
    active             BOOLEAN NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (module_code, name)
);

DROP TRIGGER IF EXISTS trg_pipeline_definitions_updated_at ON pipeline_definitions;
CREATE TRIGGER trg_pipeline_definitions_updated_at
    BEFORE UPDATE ON pipeline_definitions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. pipeline_stages
CREATE TABLE IF NOT EXISTS pipeline_stages (
    pipeline_stage_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pipeline_id        UUID NOT NULL REFERENCES pipeline_definitions(pipeline_id) ON DELETE CASCADE,
    name               VARCHAR(120) NOT NULL,
    stage_order        INTEGER NOT NULL,
    probability        NUMERIC(5,2),
    is_won             BOOLEAN NOT NULL DEFAULT false,
    is_lost            BOOLEAN NOT NULL DEFAULT false,
    active             BOOLEAN NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (pipeline_id, stage_order)
);

CREATE INDEX IF NOT EXISTS idx_pipeline_stages_pipeline ON pipeline_stages (pipeline_id, stage_order);

-- 5. workflow_definitions
CREATE TABLE IF NOT EXISTS workflow_definitions (
    workflow_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name               VARCHAR(160) NOT NULL UNIQUE,
    entity_type        VARCHAR(100) NOT NULL,
    trigger_config     JSONB NOT NULL DEFAULT '{}',
    condition_config   JSONB NOT NULL DEFAULT '{}',
    status             VARCHAR(30) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'active', 'paused', 'archived')),
    created_by         UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_workflow_definitions_updated_at ON workflow_definitions;
CREATE TRIGGER trg_workflow_definitions_updated_at
    BEFORE UPDATE ON workflow_definitions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. workflow_versions
CREATE TABLE IF NOT EXISTS workflow_versions (
    workflow_version_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id         UUID NOT NULL REFERENCES workflow_definitions(workflow_id) ON DELETE CASCADE,
    version_number      INTEGER NOT NULL,
    trigger_config      JSONB NOT NULL DEFAULT '{}',
    condition_config    JSONB NOT NULL DEFAULT '{}',
    created_by          UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workflow_id, version_number)
);

-- 7. workflow_actions
CREATE TABLE IF NOT EXISTS workflow_actions (
    workflow_action_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id         UUID NOT NULL REFERENCES workflow_definitions(workflow_id) ON DELETE CASCADE,
    workflow_version_id UUID REFERENCES workflow_versions(workflow_version_id) ON DELETE CASCADE,
    action_order        INTEGER NOT NULL,
    action_type         VARCHAR(80) NOT NULL,
    action_config       JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_actions_wf ON workflow_actions (workflow_id, action_order);

INSERT INTO schema_migrations (migration_name) VALUES ('002_core_pipelines_fields_workflows')
    ON CONFLICT (migration_name) DO NOTHING;
