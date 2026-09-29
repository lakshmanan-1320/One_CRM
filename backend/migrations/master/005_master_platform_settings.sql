CREATE TABLE IF NOT EXISTS platform_settings (
    id SERIAL PRIMARY KEY,

    setting_key VARCHAR(100) NOT NULL UNIQUE,

    setting_value JSONB,

    is_encrypted BOOLEAN NOT NULL DEFAULT FALSE,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_settings_key
    ON platform_settings(setting_key);