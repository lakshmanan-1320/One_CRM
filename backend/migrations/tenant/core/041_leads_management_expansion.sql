-- ============================================================================
-- Migration 041: Leads Management Expansion
-- Description:
--   1. Additive fields to `leads` table for B2B/B2C, capture attribution, and follow-ups.
--   2. Seed 18 standard lead sources into `lead_sources` with ON CONFLICT DO NOTHING.
--   3. Create `lead_assignment_rules` and `lead_assignment_history`.
--   4. Seed permissions `leads.assign` and `leads.convert` for client_admin and manager only.
--   5. Reuses existing `lead_conversions` table.
-- ============================================================================

-- 1. Additive columns on leads
ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS business_type VARCHAR(20) NOT NULL DEFAULT 'B2C',
    ADD COLUMN IF NOT EXISTS company_name VARCHAR(220),
    ADD COLUMN IF NOT EXISTS job_title VARCHAR(120),
    ADD COLUMN IF NOT EXISTS capture_method VARCHAR(50) NOT NULL DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS source_details JSONB NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS lost_reason TEXT,
    ADD COLUMN IF NOT EXISTS disqualification_reason TEXT;

-- Enforce check constraint for business_type if not present
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_leads_business_type' AND conrelid = 'leads'::regclass
    ) THEN
        ALTER TABLE leads ADD CONSTRAINT chk_leads_business_type CHECK (business_type IN ('B2B', 'B2C'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_leads_business_type ON leads(business_type);
CREATE INDEX IF NOT EXISTS idx_leads_capture_method ON leads(capture_method);
CREATE INDEX IF NOT EXISTS idx_leads_next_follow_up ON leads(next_follow_up_at);
CREATE INDEX IF NOT EXISTS idx_leads_created_by ON leads(created_by);

-- 2. Seed 18 standard lead sources
INSERT INTO lead_sources (source_code, name, source_type, active, configuration)
VALUES
    ('meta_ads', 'Meta Ads', 'digital_ads', true, '{"provider":"meta"}'),
    ('google_ads', 'Google Ads', 'digital_ads', true, '{"provider":"google"}'),
    ('linkedin_ads', 'LinkedIn Ads', 'digital_ads', true, '{"provider":"linkedin"}'),
    ('instagram_organic', 'Instagram Organic', 'social_organic', true, '{}'),
    ('facebook_organic', 'Facebook Organic', 'social_organic', true, '{}'),
    ('linkedin_organic', 'LinkedIn Organic', 'social_organic', true, '{}'),
    ('google_organic', 'Google Organic', 'search_organic', true, '{}'),
    ('website', 'Website', 'digital_web', true, '{}'),
    ('whatsapp', 'WhatsApp', 'messaging', true, '{}'),
    ('email_campaign', 'Email Campaign', 'marketing', true, '{}'),
    ('phone_call', 'Phone Call', 'direct', true, '{}'),
    ('manual', 'Manual Entry', 'direct', true, '{}'),
    ('referral', 'Referral', 'referral', true, '{}'),
    ('partner', 'Partner', 'partner', true, '{}'),
    ('event', 'Event', 'event', true, '{}'),
    ('third_party_portal', 'Third Party Portal', 'partner', true, '{}'),
    ('other', 'Other', 'other', true, '{}'),
    ('unknown', 'Unknown', 'unknown', true, '{}')
ON CONFLICT (source_code) DO NOTHING;

-- 3. Lead Assignment Rules & State
CREATE TABLE IF NOT EXISTS lead_assignment_rules (
    rule_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_name VARCHAR(120) NOT NULL DEFAULT 'Default Round Robin',
    rule_type VARCHAR(50) NOT NULL DEFAULT 'round_robin',
    is_active BOOLEAN NOT NULL DEFAULT true,
    eligible_role_codes JSONB NOT NULL DEFAULT '["employee", "manager"]'::jsonb,
    eligible_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_assigned_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    assignment_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed single default rule if table is empty
INSERT INTO lead_assignment_rules (rule_name, rule_type, is_active)
SELECT 'Default Round Robin', 'round_robin', true
WHERE NOT EXISTS (SELECT 1 FROM lead_assignment_rules WHERE rule_type = 'round_robin');

-- 4. Lead Assignment History
CREATE TABLE IF NOT EXISTS lead_assignment_history (
    history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
    previous_owner_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    new_owner_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    assignment_method VARCHAR(50) NOT NULL DEFAULT 'manual',
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_assignment_history_lead ON lead_assignment_history(lead_id);

-- 5. Seed permissions: leads.assign and leads.convert
INSERT INTO permissions (permission_code, module_name, action_name, is_system)
VALUES
    ('leads.assign', 'leads', 'assign', true),
    ('leads.convert', 'leads', 'convert', true)
ON CONFLICT (permission_code) DO NOTHING;

-- Grant leads.assign to client_admin (all) and manager (team). Employee gets neither.
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin' AND p.permission_code = 'leads.assign'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'team'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'manager' AND p.permission_code = 'leads.assign'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant leads.convert to client_admin (all) and manager (team). Employee gets neither.
INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'all'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'client_admin' AND p.permission_code = 'leads.convert'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.role_id, p.permission_id, 'team'
FROM roles r
CROSS JOIN permissions p
WHERE r.role_code = 'manager' AND p.permission_code = 'leads.convert'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 6. Record in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('041_leads_management_expansion')
ON CONFLICT (migration_name) DO NOTHING;
