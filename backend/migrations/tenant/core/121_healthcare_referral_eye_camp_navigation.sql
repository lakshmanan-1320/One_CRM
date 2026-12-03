BEGIN;

ALTER TABLE client_navigation_submenus
  ADD COLUMN IF NOT EXISTS parent_submenu_key VARCHAR(100);
ALTER TABLE client_navigation_submenus
  ADD COLUMN IF NOT EXISTS module_code VARCHAR(100);

-- Each page is linked to its own module entitlement so it can be switched on
-- or off per workspace (see 112_healthcare_nested_module_navigation.sql).
INSERT INTO client_navigation_submenus
  (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active, parent_submenu_key, module_code)
VALUES
  ('healthcare_crm','referral-tracking','Referral Tracking','/module/healthcare/referrals',15,true,NULL,'hc_referral_tracking'),
  ('healthcare_crm','referrers','Referrers','/module/healthcare/referrals/referrers',1,true,'referral-tracking','hc_referrers'),
  ('healthcare_crm','referrals','Referrals','/module/healthcare/referrals',2,true,'referral-tracking','hc_referrals'),
  ('healthcare_crm','referral-reports','Referral & Camp Reports','/module/healthcare/referrals/reports',3,true,'referral-tracking','hc_referral_reports'),
  ('healthcare_crm','ophthalmology-eye-camps','Eye Camps','/module/healthcare/ophthalmology/eye-camps',8,true,'ophthalmology','hc_ophthalmology_eye_camps')
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true,
  parent_submenu_key = EXCLUDED.parent_submenu_key,
  module_code = EXCLUDED.module_code;

-- Leads created from eye camps are attributed to their own source.
INSERT INTO lead_sources (source_code, name, source_type, active, configuration)
VALUES ('eye_camp', 'Eye Camp', 'event', true, '{}'::jsonb)
ON CONFLICT (source_code) DO NOTHING;

COMMIT;
