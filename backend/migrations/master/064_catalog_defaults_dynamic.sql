-- backend/migrations/master/064_catalog_defaults_dynamic.sql
--
-- Makes the industry catalogue defaults the single source for every company's
-- Products & Services setup (no copies in code):
--   1. industry_catalog_templates gets billing types, tax rates, code prefix,
--      currency and an on/off switch.
--   2. Dropdown options become { value, label, active } so a label can be
--      renamed or an option switched off without breaking saved items.
--   3. Adds the Banking defaults (they only existed in code).
--   4. platform_currencies: the currency list companies choose from.

ALTER TABLE industry_catalog_templates
  ADD COLUMN IF NOT EXISTS billing_types JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS tax_rates     JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS code_prefix   VARCHAR(10),
  ADD COLUMN IF NOT EXISTS currency      VARCHAR(10) NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS is_active     BOOLEAN NOT NULL DEFAULT true;

-- Plain-text options -> { value, label, active } (value = the original text).
UPDATE industry_catalog_templates t
   SET field_definitions = (
     SELECT COALESCE(jsonb_agg(
              CASE WHEN jsonb_typeof(f->'options') = 'array' THEN
                f || jsonb_build_object('options', (
                  SELECT COALESCE(jsonb_agg(
                           CASE WHEN jsonb_typeof(o) = 'string'
                                THEN jsonb_build_object('value', o #>> '{}', 'label', o #>> '{}', 'active', true)
                                ELSE o END
                           ORDER BY oi), '[]'::jsonb)
                    FROM jsonb_array_elements(f->'options') WITH ORDINALITY AS opt(o, oi)))
              ELSE f END
              ORDER BY fi), '[]'::jsonb)
       FROM jsonb_array_elements(t.field_definitions) WITH ORDINALITY AS fd(f, fi))
 WHERE jsonb_typeof(t.field_definitions) = 'array'
   AND jsonb_array_length(t.field_definitions) > 0;

-- Indian GST slabs as the starting tax list (each company can change its own).
UPDATE industry_catalog_templates
   SET tax_rates = '[
         {"value": 0,  "label": "No tax (0%)", "active": true},
         {"value": 5,  "label": "GST 5%",      "active": true},
         {"value": 12, "label": "GST 12%",     "active": true},
         {"value": 18, "label": "GST 18%",     "active": true},
         {"value": 28, "label": "GST 28%",     "active": true}
       ]'::jsonb
 WHERE tax_rates = '[]'::jsonb;

UPDATE industry_catalog_templates SET code_prefix = 'CRS', billing_types = '[
    {"value": "one_time",         "label": "One-time fee",  "active": true},
    {"value": "installments",     "label": "Instalments",   "active": true},
    {"value": "per_semester",     "label": "Per semester",  "active": true},
    {"value": "recurring_yearly", "label": "Per year",      "active": true}
  ]'::jsonb
 WHERE industry_key = 'education' AND billing_types = '[]'::jsonb;

UPDATE industry_catalog_templates SET code_prefix = 'TRT', billing_types = '[
    {"value": "one_time",    "label": "One-time / per visit", "active": true},
    {"value": "per_session", "label": "Per session",          "active": true},
    {"value": "package",     "label": "Package",              "active": true}
  ]'::jsonb
 WHERE industry_key = 'healthcare' AND billing_types = '[]'::jsonb;

UPDATE industry_catalog_templates SET code_prefix = 'FIN', billing_types = '[
    {"value": "one_time",          "label": "One-time fee",            "active": true},
    {"value": "recurring_monthly", "label": "Monthly (EMI / premium)", "active": true},
    {"value": "recurring_yearly",  "label": "Yearly (fee / premium)",  "active": true}
  ]'::jsonb
 WHERE industry_key = 'bfsi' AND billing_types = '[]'::jsonb;

UPDATE industry_catalog_templates SET code_prefix = 'SVC', billing_types = '[
    {"value": "one_time",          "label": "One-time",    "active": true},
    {"value": "recurring_monthly", "label": "Monthly",     "active": true},
    {"value": "recurring_yearly",  "label": "Yearly",      "active": true},
    {"value": "usage",             "label": "Usage-based", "active": true}
  ]'::jsonb
 WHERE industry_key = 'technology' AND billing_types = '[]'::jsonb;

UPDATE industry_catalog_templates SET code_prefix = 'PRD', billing_types = '[
    {"value": "one_time",          "label": "One-time", "active": true},
    {"value": "recurring_monthly", "label": "Monthly",  "active": true},
    {"value": "recurring_yearly",  "label": "Yearly",   "active": true}
  ]'::jsonb
 WHERE industry_key = 'general' AND billing_types = '[]'::jsonb;

-- Banking defaults (previously only in code).
INSERT INTO industry_catalog_templates (
  industry_key, industry_name, item_singular, item_plural, pricing_model,
  field_definitions, default_categories, billing_types, tax_rates, code_prefix, currency
) VALUES (
  'banking', 'Banking', 'Financial Product', 'Financial Products', 'standard',
  '[
    {"key": "product_type", "label": "Product Type", "type": "select", "required": true, "show_in_table": true, "order": 1,
     "options": [
       {"value": "Savings Account", "label": "Savings Account", "active": true},
       {"value": "Current Account", "label": "Current Account", "active": true},
       {"value": "Fixed Deposit",   "label": "Fixed Deposit",   "active": true},
       {"value": "Personal Loan",   "label": "Personal Loan",   "active": true},
       {"value": "Home Loan",       "label": "Home Loan",       "active": true},
       {"value": "Credit Card",     "label": "Credit Card",     "active": true}
     ]},
    {"key": "interest_rate_pct", "label": "Interest Rate (% p.a.)", "type": "number", "required": false, "show_in_table": true, "placeholder": "e.g. 7.5", "order": 2},
    {"key": "min_balance", "label": "Minimum Balance", "type": "number", "required": false, "show_in_table": false, "placeholder": "e.g. 10000", "order": 3}
  ]'::jsonb,
  '["Savings & Current Accounts", "Deposits", "Loans", "Cards"]'::jsonb,
  '[
    {"value": "one_time",          "label": "One-time fee",  "active": true},
    {"value": "recurring_monthly", "label": "Monthly (EMI)", "active": true},
    {"value": "recurring_yearly",  "label": "Yearly fee",    "active": true}
  ]'::jsonb,
  '[
    {"value": 0,  "label": "No tax (0%)", "active": true},
    {"value": 18, "label": "GST 18%",     "active": true}
  ]'::jsonb,
  'FIN', 'INR'
) ON CONFLICT (industry_key) DO NOTHING;

-- Currencies companies can choose from.
CREATE TABLE IF NOT EXISTS platform_currencies (
  code        VARCHAR(10) PRIMARY KEY,
  name        VARCHAR(80) NOT NULL,
  symbol      VARCHAR(10) NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

INSERT INTO platform_currencies (code, name, symbol, sort_order) VALUES
  ('INR', 'Indian Rupee',       '₹',   1),
  ('USD', 'US Dollar',          '$',   2),
  ('EUR', 'Euro',               '€',   3),
  ('GBP', 'British Pound',      '£',   4),
  ('AED', 'UAE Dirham',         'AED', 5),
  ('SAR', 'Saudi Riyal',        'SAR', 6),
  ('QAR', 'Qatari Riyal',       'QAR', 7),
  ('SGD', 'Singapore Dollar',   'S$',  8),
  ('AUD', 'Australian Dollar',  'A$',  9),
  ('CAD', 'Canadian Dollar',    'C$',  10)
ON CONFLICT (code) DO NOTHING;
