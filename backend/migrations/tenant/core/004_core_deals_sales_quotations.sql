-- TENANT CORE MIGRATION: 004
-- Domain: Opportunities, Deals, Quotations, Proposals & Forecasting
-- Tables: opportunities, deals, quotations, proposals, forecasts, deal_outcomes
-- Context: Every dedicated tenant database

-- 1. opportunities
CREATE TABLE IF NOT EXISTS opportunities (
    opportunity_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id          UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    account_id          UUID REFERENCES accounts(account_id) ON DELETE SET NULL,
    owner_user_id       UUID REFERENCES users(user_id) ON DELETE SET NULL,
    pipeline_id         UUID REFERENCES pipeline_definitions(pipeline_id) ON DELETE SET NULL,
    stage_id            UUID REFERENCES pipeline_stages(pipeline_stage_id) ON DELETE SET NULL,
    name                VARCHAR(240) NOT NULL,
    value               NUMERIC(18,2) NOT NULL DEFAULT 0,
    probability         NUMERIC(5,2),
    expected_close_date DATE,
    status              VARCHAR(30) NOT NULL DEFAULT 'open',
    custom_fields       JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_opportunities_owner ON opportunities (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_opportunities_stage ON opportunities (stage_id);

DROP TRIGGER IF EXISTS trg_opportunities_updated_at ON opportunities;
CREATE TRIGGER trg_opportunities_updated_at
    BEFORE UPDATE ON opportunities
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. deals
CREATE TABLE IF NOT EXISTS deals (
    deal_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id      UUID REFERENCES opportunities(opportunity_id) ON DELETE SET NULL,
    account_id          UUID REFERENCES accounts(account_id) ON DELETE SET NULL,
    contact_id          UUID REFERENCES contacts(contact_id) ON DELETE SET NULL,
    owner_user_id       UUID REFERENCES users(user_id) ON DELETE SET NULL,
    pipeline_id         UUID REFERENCES pipeline_definitions(pipeline_id) ON DELETE SET NULL,
    stage_id            UUID REFERENCES pipeline_stages(pipeline_stage_id) ON DELETE SET NULL,
    name                VARCHAR(240) NOT NULL,
    amount              NUMERIC(18,2) NOT NULL DEFAULT 0,
    probability         NUMERIC(5,2),
    expected_close_date DATE,
    status              VARCHAR(30) NOT NULL DEFAULT 'open',
    won_lost_reason     VARCHAR(300),
    closed_at           TIMESTAMPTZ,
    custom_fields       JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deals_owner ON deals (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_deals_stage ON deals (stage_id);
CREATE INDEX IF NOT EXISTS idx_deals_account ON deals (account_id);

DROP TRIGGER IF EXISTS trg_deals_updated_at ON deals;
CREATE TRIGGER trg_deals_updated_at
    BEFORE UPDATE ON deals
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. quotations
CREATE TABLE IF NOT EXISTS quotations (
    quotation_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id   UUID REFERENCES opportunities(opportunity_id) ON DELETE SET NULL,
    deal_id          UUID REFERENCES deals(deal_id) ON DELETE SET NULL,
    quotation_number VARCHAR(100) NOT NULL UNIQUE,
    amount           NUMERIC(18,2) NOT NULL DEFAULT 0,
    status           VARCHAR(50) NOT NULL DEFAULT 'draft',
    valid_until      DATE,
    data             JSONB NOT NULL DEFAULT '{}',
    created_by       UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_quotations_updated_at ON quotations;
CREATE TRIGGER trg_quotations_updated_at
    BEFORE UPDATE ON quotations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. proposals
CREATE TABLE IF NOT EXISTS proposals (
    proposal_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id UUID REFERENCES opportunities(opportunity_id) ON DELETE SET NULL,
    deal_id        UUID REFERENCES deals(deal_id) ON DELETE SET NULL,
    title          VARCHAR(240) NOT NULL,
    status         VARCHAR(50) NOT NULL DEFAULT 'draft',
    content        JSONB NOT NULL DEFAULT '{}',
    created_by     UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_proposals_updated_at ON proposals;
CREATE TRIGGER trg_proposals_updated_at
    BEFORE UPDATE ON proposals
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. forecasts
CREATE TABLE IF NOT EXISTS forecasts (
    forecast_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    period_start  DATE NOT NULL,
    period_end    DATE NOT NULL,
    target        NUMERIC(18,2) NOT NULL DEFAULT 0,
    forecast      NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual        NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (period_end >= period_start)
);

CREATE INDEX IF NOT EXISTS idx_forecasts_owner ON forecasts (owner_user_id, period_start);

DROP TRIGGER IF EXISTS trg_forecasts_updated_at ON forecasts;
CREATE TRIGGER trg_forecasts_updated_at
    BEFORE UPDATE ON forecasts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. deal_outcomes
CREATE TABLE IF NOT EXISTS deal_outcomes (
    outcome_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id      UUID NOT NULL REFERENCES deals(deal_id) ON DELETE CASCADE,
    outcome      VARCHAR(40) NOT NULL,
    reason       VARCHAR(300),
    notes        TEXT,
    created_by   UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deal_outcomes_deal ON deal_outcomes (deal_id);

INSERT INTO schema_migrations (migration_name) VALUES ('004_core_deals_sales_quotations')
    ON CONFLICT (migration_name) DO NOTHING;
