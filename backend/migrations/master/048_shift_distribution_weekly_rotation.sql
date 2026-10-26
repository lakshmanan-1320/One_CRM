-- MASTER DATABASE MIGRATION: 048
-- Purpose: Distribute a department across shifts and rotate it weekly.
--
-- A rotation belongs to one department and cycles its members through an
-- ordered list of shifts (e.g. Morning -> Evening -> Night). Every
-- `rotate_every_days` days from `anchor_date`, each member moves one step.
-- The rotation job keeps platform_user_shifts in sync (history is preserved:
-- each period is its own assignment row).

CREATE TABLE IF NOT EXISTS platform_shift_rotations (
    rotation_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id       UUID NOT NULL REFERENCES platform_departments(department_id) ON DELETE CASCADE,
    shift_cycle         JSONB NOT NULL,                      -- ordered array of shift_id
    anchor_date         DATE NOT NULL,                       -- first day of period 0
    rotate_every_days   INTEGER NOT NULL DEFAULT 7 CHECK (rotate_every_days > 0),
    is_active           BOOLEAN NOT NULL DEFAULT true,
    last_reconciled_on  DATE,
    created_by          UUID REFERENCES platform_users(platform_user_id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_shift_cycle_array CHECK (jsonb_typeof(shift_cycle) = 'array' AND jsonb_array_length(shift_cycle) > 0)
);

-- One active rotation per department.
CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_shift_rotations_active_department
    ON platform_shift_rotations (department_id) WHERE is_active;

DROP TRIGGER IF EXISTS trg_platform_shift_rotations_updated_at ON platform_shift_rotations;
CREATE TRIGGER trg_platform_shift_rotations_updated_at
    BEFORE UPDATE ON platform_shift_rotations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS platform_shift_rotation_members (
    rotation_id       UUID NOT NULL REFERENCES platform_shift_rotations(rotation_id) ON DELETE CASCADE,
    platform_user_id  UUID NOT NULL REFERENCES platform_users(platform_user_id) ON DELETE CASCADE,
    start_index       INTEGER NOT NULL CHECK (start_index >= 0),  -- position in shift_cycle for period 0
    PRIMARY KEY (rotation_id, platform_user_id)
);

-- A person rotates with at most one department.
CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_shift_rotation_members_user
    ON platform_shift_rotation_members (platform_user_id);
