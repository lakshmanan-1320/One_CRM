CREATE TABLE IF NOT EXISTS lead_types (
    lead_type_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type_code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO lead_types (type_code, name)
VALUES
    ('cold', 'Cold'),
    ('warm', 'Warm'),
    ('hot', 'Hot')
ON CONFLICT (type_code) DO NOTHING;

ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS lead_type_id UUID;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'leads_lead_type_id_fkey'
          AND conrelid = 'leads'::regclass
    ) THEN
        ALTER TABLE leads
            ADD CONSTRAINT leads_lead_type_id_fkey
            FOREIGN KEY (lead_type_id)
            REFERENCES lead_types(lead_type_id)
            ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_leads_lead_type_id
    ON leads (lead_type_id);
