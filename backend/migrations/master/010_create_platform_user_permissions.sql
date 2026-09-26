-- Direct, per-platform-user access grants. Super Admin users are intentionally excluded by the API.
CREATE TABLE IF NOT EXISTS platform_user_permissions (
    platform_user_id UUID NOT NULL REFERENCES platform_users(platform_user_id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES platform_permissions(permission_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (platform_user_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_platform_user_permissions_user
    ON platform_user_permissions(platform_user_id);

CREATE INDEX IF NOT EXISTS idx_platform_user_permissions_permission
    ON platform_user_permissions(permission_id);
