-- backend/migrations/master/063_seed_industry_catalog_defaults.sql
-- Master DB presets for dynamic Products & Services / Catalogue engine.
-- Stores default terminology, category hierarchy, and dynamic custom field schemas per industry.

CREATE TABLE IF NOT EXISTS industry_catalog_templates (
    template_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    industry_key       VARCHAR(80) NOT NULL UNIQUE,
    industry_name      VARCHAR(120) NOT NULL,
    item_singular      VARCHAR(80) NOT NULL,
    item_plural        VARCHAR(80) NOT NULL,
    pricing_model      VARCHAR(50) NOT NULL DEFAULT 'standard',
    field_definitions  JSONB NOT NULL DEFAULT '[]',
    default_categories JSONB NOT NULL DEFAULT '[]',
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed industry catalogue presets
INSERT INTO industry_catalog_templates (
    industry_key,
    industry_name,
    item_singular,
    item_plural,
    pricing_model,
    field_definitions,
    default_categories
) VALUES
(
    'education',
    'Education & EdTech',
    'Course',
    'Courses',
    'installments',
    '[
        {"key": "duration", "label": "Duration", "type": "text", "required": true, "show_in_table": true, "placeholder": "e.g. 2 Years / 4 Semesters", "order": 1},
        {"key": "delivery_mode", "label": "Delivery Mode", "type": "select", "required": true, "show_in_table": true, "options": ["On-Campus", "Online", "Hybrid"], "order": 2},
        {"key": "intake", "label": "Intake Batch", "type": "select", "required": false, "show_in_table": true, "options": ["Spring", "Fall", "Summer", "Rolling"], "order": 3},
        {"key": "seats", "label": "Seats / Capacity", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 60", "order": 4},
        {"key": "accreditation", "label": "Accreditation", "type": "text", "required": false, "show_in_table": false, "placeholder": "e.g. AICTE / UGC / ABET", "order": 5}
    ]'::jsonb,
    '["Undergraduate Programs", "Postgraduate Programs", "Certifications & Diplomas", "Executive Education", "Short Courses"]'::jsonb
),
(
    'healthcare',
    'Healthcare & Clinics',
    'Treatment',
    'Treatments & Services',
    'standard',
    '[
        {"key": "department", "label": "Department", "type": "select", "required": true, "show_in_table": true, "options": ["General Medicine", "Dental", "Cardiology", "Orthopedics", "Pediatrics", "Dermatology"], "order": 1},
        {"key": "practitioner_type", "label": "Practitioner Type", "type": "select", "required": false, "show_in_table": true, "options": ["General Physician", "Surgeon", "Specialist Doctor", "Therapist"], "order": 2},
        {"key": "duration_minutes", "label": "Duration (Minutes)", "type": "number", "required": false, "show_in_table": true, "placeholder": "e.g. 45", "order": 3},
        {"key": "sessions_included", "label": "Sessions Included", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 1", "order": 4}
    ]'::jsonb,
    '["General Consultation", "Diagnostics & Labs", "Dental Care", "Cardiology", "Surgical Packages", "Physiotherapy"]'::jsonb
),
(
    'bfsi',
    'Banking, Financial Services & Insurance',
    'Financial Product',
    'Financial Products',
    'standard',
    '[
        {"key": "product_type", "label": "Product Type", "type": "select", "required": true, "show_in_table": true, "options": ["Unsecured Loan", "Secured Loan", "Credit Card", "Term Insurance", "Health Insurance", "Investment Fund"], "order": 1},
        {"key": "interest_rate_pct", "label": "Interest Rate (% p.a.)", "type": "number", "required": false, "show_in_table": true, "placeholder": "e.g. 10.5", "order": 2},
        {"key": "min_tenure_months", "label": "Min Tenure (Months)", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 12", "order": 3},
        {"key": "max_tenure_months", "label": "Max Tenure (Months)", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 60", "order": 4},
        {"key": "min_amount", "label": "Min Amount", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 50000", "order": 5},
        {"key": "max_amount", "label": "Max Amount", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 5000000", "order": 6}
    ]'::jsonb,
    '["Personal Loans", "Home Loans", "Credit Cards", "Fixed Deposits", "Insurance Policies", "Mutual Funds"]'::jsonb
),
(
    'technology',
    'Software & Technology Services',
    'Product / Service',
    'Products & Services',
    'recurring',
    '[
        {"key": "sku", "label": "SKU / Code", "type": "text", "required": false, "show_in_table": true, "placeholder": "e.g. SAAS-TIER-1", "order": 1},
        {"key": "billing_cycle", "label": "Billing Cycle", "type": "select", "required": true, "show_in_table": true, "options": ["Monthly", "Annual", "One-Time", "Usage-Based"], "order": 2},
        {"key": "unit_of_measure", "label": "Unit of Measure", "type": "select", "required": false, "show_in_table": false, "options": ["Per User / Seat", "Per Hour", "Per Server", "Per Project"], "order": 3},
        {"key": "sla_tier", "label": "SLA Tier", "type": "select", "required": false, "show_in_table": false, "options": ["Standard (99.5%)", "Premium (99.9%)", "Mission Critical (99.99%)"], "order": 4}
    ]'::jsonb,
    '["SaaS Subscriptions", "Professional Services", "Managed Support", "Consulting", "Cloud Infrastructure"]'::jsonb
),
(
    'general',
    'General Commerce & Multi-Industry',
    'Product / Service',
    'Products & Services',
    'standard',
    '[
        {"key": "sku", "label": "SKU / Code", "type": "text", "required": false, "show_in_table": true, "placeholder": "e.g. ITEM-001", "order": 1},
        {"key": "unit", "label": "Unit", "type": "select", "required": false, "show_in_table": true, "options": ["Piece", "Box", "Kg", "Litre", "Hour", "Unit"], "order": 2},
        {"key": "brand", "label": "Brand / Manufacturer", "type": "text", "required": false, "show_in_table": false, "placeholder": "e.g. Brand Name", "order": 3}
    ]'::jsonb,
    '["General Products", "Services", "Subscriptions", "Hardware"]'::jsonb
)
ON CONFLICT (industry_key) DO UPDATE SET
    industry_name = EXCLUDED.industry_name,
    item_singular = EXCLUDED.item_singular,
    item_plural = EXCLUDED.item_plural,
    pricing_model = EXCLUDED.pricing_model,
    field_definitions = EXCLUDED.field_definitions,
    default_categories = EXCLUDED.default_categories,
    updated_at = NOW();

-- Register Migration in schema_migrations
INSERT INTO schema_migrations (migration_name)
VALUES ('063_seed_industry_catalog_defaults')
ON CONFLICT (migration_name) DO NOTHING;

