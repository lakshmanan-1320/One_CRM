-- MASTER DATABASE MIGRATION: 025
-- Purpose: Create platform_shifts and platform_user_shifts tables for dynamic shift management and register navigation catalog
-- Database: Unified_CRM

-- 1. Master shifts table
CREATE TABLE IF NOT EXISTS platform_shifts (
    shift_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_name      VARCHAR(120) NOT NULL,
    shift_code      VARCHAR(60) NOT NULL UNIQUE,
    start_time      TIME NOT NULL,
    end_time        TIME NOT NULL,
    timezone        VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    working_days    JSONB NOT NULL DEFAULT '["Monday","Tuesday","Wednesday","Thursday","Friday"]'::jsonb,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_shift_times_differ CHECK (start_time <> end_time)
);

CREATE INDEX IF NOT EXISTS idx_platform_shifts_is_active 
    ON platform_shifts (is_active);

CREATE INDEX IF NOT EXISTS idx_platform_shifts_shift_code 
    ON platform_shifts (shift_code);

-- Auto-update updated_at timestamp trigger for platform_shifts
CREATE TRIGGER trg_platform_shifts_updated_at
    BEFORE UPDATE ON platform_shifts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Shift assignments table (preserves history with ON DELETE RESTRICT on shift_id)
CREATE TABLE IF NOT EXISTS platform_user_shifts (
    user_shift_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_user_id UUID NOT NULL REFERENCES platform_users(platform_user_id) ON DELETE CASCADE,
    shift_id         UUID NOT NULL REFERENCES platform_shifts(shift_id) ON DELETE RESTRICT,
    effective_from   DATE NOT NULL,
    effective_to     DATE NULL,
    is_active        BOOLEAN NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_effective_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX IF NOT EXISTS idx_user_shifts_user_id_active 
    ON platform_user_shifts (platform_user_id, is_active);

CREATE INDEX IF NOT EXISTS idx_user_shifts_shift_id 
    ON platform_user_shifts (shift_id, is_active);

CREATE INDEX IF NOT EXISTS idx_user_shifts_effective_range 
    ON platform_user_shifts (platform_user_id, effective_from, effective_to);

-- Auto-update updated_at timestamp trigger for platform_user_shifts
CREATE TRIGGER trg_platform_user_shifts_updated_at
    BEFORE UPDATE ON platform_user_shifts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Register Shifts menu and submenu in platform navigation catalog
INSERT INTO platform_navigation_menus (menu_key, menu_label, menu_path, icon, sort_order, is_active)
VALUES ('shifts', 'Shift Management', '/platform/shifts', 'shifts', 26, true)
ON CONFLICT (menu_key) DO UPDATE SET
    menu_label = EXCLUDED.menu_label,
    menu_path = EXCLUDED.menu_path,
    icon = EXCLUDED.icon,
    sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO platform_navigation_submenus (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
VALUES ('shifts', 'all_shifts', 'All Shifts', '/platform/shifts', 10, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
    submenu_label = EXCLUDED.submenu_label,
    submenu_path = EXCLUDED.submenu_path,
    sort_order = EXCLUDED.sort_order,
    is_active = true;

-- Record migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('025_create_platform_shifts')
ON CONFLICT (migration_name) DO NOTHING;
