-- Store the currently saved role arrangement as a tenant-level hierarchy.
-- The roles table remains the role catalog; this table is the saved snapshot.
CREATE TABLE IF NOT EXISTS role_hierarchy (
    role_id UUID PRIMARY KEY REFERENCES roles(role_id) ON DELETE CASCADE,
    parent_role_id UUID REFERENCES roles(role_id) ON DELETE SET NULL,
    hierarchy_level INTEGER NOT NULL UNIQUE CHECK (hierarchy_level > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_role_hierarchy_parent_role_id
    ON role_hierarchy(parent_role_id);

-- Initialize the saved snapshot for tenants that already have a configured
-- hierarchy in roles.
INSERT INTO role_hierarchy (role_id, parent_role_id, hierarchy_level)
SELECT role_id, parent_role_id, hierarchy_level
FROM roles
WHERE hierarchy_level > 0
ON CONFLICT (role_id) DO UPDATE
SET parent_role_id = EXCLUDED.parent_role_id,
    hierarchy_level = EXCLUDED.hierarchy_level,
    updated_at = NOW();
