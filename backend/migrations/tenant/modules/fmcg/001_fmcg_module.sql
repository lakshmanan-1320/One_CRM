-- TENANT MODULE MIGRATION: fmcg/001
-- Module: FMCG & Field Sales
-- Tables: outlets, routes, field_visits, gps_checkins, orders,
--         order_items, stock, expenses, targets
-- Context: Tenant database when "fmcg" module is enabled

-- 1. outlets
CREATE TABLE IF NOT EXISTS outlets (
    outlet_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id      UUID REFERENCES accounts(account_id) ON DELETE SET NULL,
    name            VARCHAR(200) NOT NULL,
    outlet_type     VARCHAR(80),
    contact_person  VARCHAR(160),
    phone           VARCHAR(40),
    address         JSONB NOT NULL DEFAULT '{}',
    geo_location    JSONB NOT NULL DEFAULT '{}',
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_outlets_updated_at
    BEFORE UPDATE ON outlets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. routes
CREATE TABLE IF NOT EXISTS routes (
    route_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assigned_to  UUID REFERENCES users(user_id) ON DELETE SET NULL,
    name         VARCHAR(180) NOT NULL,
    route_date   DATE NOT NULL,
    status       VARCHAR(50) NOT NULL DEFAULT 'planned',
    route_data   JSONB NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_routes_assigned ON routes (assigned_to, route_date);

CREATE TRIGGER trg_routes_updated_at
    BEFORE UPDATE ON routes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. field_visits
CREATE TABLE IF NOT EXISTS field_visits (
    visit_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    route_id     UUID REFERENCES routes(route_id) ON DELETE SET NULL,
    outlet_id    UUID NOT NULL REFERENCES outlets(outlet_id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    check_in_at  TIMESTAMPTZ,
    check_out_at TIMESTAMPTZ,
    outcome      VARCHAR(160),
    notes        TEXT,
    metadata     JSONB NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_field_visits_user ON field_visits (user_id);
CREATE INDEX IF NOT EXISTS idx_field_visits_outlet ON field_visits (outlet_id);

-- 4. gps_checkins
CREATE TABLE IF NOT EXISTS gps_checkins (
    checkin_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    field_visit_id  UUID REFERENCES field_visits(visit_id) ON DELETE SET NULL,
    latitude        NUMERIC(10,7) NOT NULL,
    longitude       NUMERIC(10,7) NOT NULL,
    accuracy_meters NUMERIC(10,2),
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata        JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_gps_user ON gps_checkins (user_id, recorded_at DESC);

-- 5. orders
CREATE TABLE IF NOT EXISTS orders (
    order_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    outlet_id     UUID REFERENCES outlets(outlet_id) ON DELETE SET NULL,
    owner_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    order_number  VARCHAR(100) NOT NULL UNIQUE,
    status        VARCHAR(60) NOT NULL DEFAULT 'draft',
    total_amount  NUMERIC(18,2) NOT NULL DEFAULT 0,
    metadata      JSONB NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_outlet ON orders (outlet_id);

CREATE TRIGGER trg_orders_updated_at
    BEFORE UPDATE ON orders
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. order_items
CREATE TABLE IF NOT EXISTS order_items (
    item_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id   UUID NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    item_code  VARCHAR(120) NOT NULL,
    item_name  VARCHAR(240) NOT NULL,
    quantity   NUMERIC(18,3) NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
    line_total NUMERIC(18,2) NOT NULL CHECK (line_total >= 0),
    metadata   JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);

-- 7. stock
CREATE TABLE IF NOT EXISTS stock (
    stock_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_code  VARCHAR(120) NOT NULL UNIQUE,
    item_name  VARCHAR(240) NOT NULL,
    quantity   NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    metadata   JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_stock_updated_at
    BEFORE UPDATE ON stock
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. expenses
CREATE TABLE IF NOT EXISTS expenses (
    expense_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    amount            NUMERIC(18,2) NOT NULL CHECK (amount >= 0),
    expense_type      VARCHAR(100) NOT NULL,
    expense_date      DATE NOT NULL,
    status            VARCHAR(50) NOT NULL DEFAULT 'submitted',
    notes             TEXT,
    receipt_object_key TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_user ON expenses (user_id, expense_date DESC);

CREATE TRIGGER trg_expenses_updated_at
    BEFORE UPDATE ON expenses
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 9. targets
CREATE TABLE IF NOT EXISTS targets (
    target_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    target_type  VARCHAR(100) NOT NULL,
    period_start DATE NOT NULL,
    period_end   DATE NOT NULL,
    target_value NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_value NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (period_end >= period_start)
);

CREATE INDEX IF NOT EXISTS idx_targets_user ON targets (user_id, period_start);

CREATE TRIGGER trg_targets_updated_at
    BEFORE UPDATE ON targets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO schema_migrations (migration_name) VALUES ('fmcg/001_fmcg_module')
    ON CONFLICT (migration_name) DO NOTHING;
