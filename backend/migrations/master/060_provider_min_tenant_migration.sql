-- Master Migration 060: Store provider tenant-schema prerequisites in the catalog.
ALTER TABLE public.provider_definitions
  ADD COLUMN IF NOT EXISTS min_tenant_migration VARCHAR(160);

UPDATE public.provider_definitions
SET min_tenant_migration = CASE provider_code
  WHEN 'website_form' THEN '050_create_lead_integrations_framework'
  WHEN 'webhook' THEN '050_create_lead_integrations_framework'
  WHEN 'csv_import' THEN '050_create_lead_integrations_framework'
  WHEN 'google_sheets' THEN '051_create_integration_connections_and_sync'
  WHEN 'meta_lead_ads' THEN '052_add_meta_google_ads_configs'
  WHEN 'google_ads' THEN '052_add_meta_google_ads_configs'
  ELSE min_tenant_migration
END,
updated_at = NOW()
WHERE provider_code IN ('website_form','webhook','csv_import','google_sheets','meta_lead_ads','google_ads')
  AND min_tenant_migration IS DISTINCT FROM CASE provider_code
    WHEN 'website_form' THEN '050_create_lead_integrations_framework'
    WHEN 'webhook' THEN '050_create_lead_integrations_framework'
    WHEN 'csv_import' THEN '050_create_lead_integrations_framework'
    WHEN 'google_sheets' THEN '051_create_integration_connections_and_sync'
    WHEN 'meta_lead_ads' THEN '052_add_meta_google_ads_configs'
    WHEN 'google_ads' THEN '052_add_meta_google_ads_configs'
  END;
