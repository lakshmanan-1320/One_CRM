BEGIN;

ALTER TABLE client_navigation_submenus
  ADD COLUMN IF NOT EXISTS parent_submenu_key VARCHAR(100);

INSERT INTO client_navigation_submenus
  (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active, parent_submenu_key)
VALUES
  ('healthcare_crm', 'doctor-registration', 'Doctor Registration', '/module/healthcare/doctors/registration', 1, true, 'doctors'),
  ('healthcare_crm', 'doctor-profiles', 'Doctor Profiles', '/module/healthcare/doctors/profile', 2, true, 'doctors'),
  ('healthcare_crm', 'roster-management', 'Roster Management', '/module/healthcare/doctors/roster', 3, true, 'doctors'),
  ('healthcare_crm', 'availability', 'Availability Management', '/module/healthcare/doctors/availability', 4, true, 'doctors'),
  ('healthcare_crm', 'leave-management', 'Leave Management', '/module/healthcare/doctors/leaves', 5, true, 'doctors'),
  ('healthcare_crm', 'performance', 'Doctor Performance', '/module/healthcare/doctors/performance', 6, true, 'doctors'),
  ('healthcare_crm', 'reports', 'Doctor Reports', '/module/healthcare/doctors/reports', 7, true, 'doctors')
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true,
  parent_submenu_key = EXCLUDED.parent_submenu_key;

COMMIT;
