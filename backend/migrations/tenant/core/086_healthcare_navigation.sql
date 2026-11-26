-- Healthcare CRM menu entries are projected only when their matching feature
-- is enabled for the tenant (see panel.service.js).
INSERT INTO client_navigation_menus(menu_key, menu_label, menu_path, icon, sort_order, is_active)
VALUES ('healthcare_crm', 'Healthcare Management', '/module/healthcare', 'industry', 46, true)
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label = EXCLUDED.menu_label,
  menu_path = EXCLUDED.menu_path,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

INSERT INTO client_navigation_submenus(menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
VALUES
  ('healthcare_crm', 'patients', 'Patient Management', '/module/healthcare/patients', 1, true),
  ('healthcare_crm', 'enquiries', 'Patient Enquiries', '/module/healthcare/enquiries', 2, true),
  ('healthcare_crm', 'appointments', 'Appointment Management', '/module/healthcare/appointments', 3, true),
  ('healthcare_crm', 'doctors', 'Doctor Management', '/module/healthcare/doctors', 4, true),
  ('healthcare_crm', 'departments', 'Department Management', '/module/healthcare/departments', 5, true),
  ('healthcare_crm', 'corporate-tieups', 'Corporate / Insurance Tie-ups', '/module/healthcare/corporate-tieups', 7, true),
  ('healthcare_crm', 'communication', 'Patient Communication', '/module/healthcare/communication', 8, true),
  ('healthcare_crm', 'insurance', 'Insurance / TPA', '/module/healthcare/insurance', 9, true),
  ('healthcare_crm', 'feedback', 'Feedback & Complaints', '/module/healthcare/feedback', 10, true)
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;
