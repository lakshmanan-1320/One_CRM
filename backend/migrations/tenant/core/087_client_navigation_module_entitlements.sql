BEGIN;

ALTER TABLE client_navigation_menus
  ADD COLUMN IF NOT EXISTS module_code VARCHAR(100);
ALTER TABLE client_navigation_submenus
  ADD COLUMN IF NOT EXISTS module_code VARCHAR(100);

-- Dashboard, User Management, and Support are workspace infrastructure.
-- CRM modules are linked to the master module catalogue by code.
UPDATE client_navigation_menus AS menu
   SET module_code = mapping.module_code
  FROM (VALUES
    ('leads', 'lead_management'),
    ('activities', 'activities'),
    ('communication', 'communication'),
    ('documents', 'documents'),
    ('catalog', 'product_catalog'),
    ('field_sales', 'field_sales'),
    ('healthcare_crm', 'healthcare_crm')
  ) AS mapping(menu_key, module_code)
 WHERE menu.menu_key = mapping.menu_key;

UPDATE client_navigation_submenus AS submenu
   SET module_code = mapping.module_code
  FROM (VALUES
    ('leads', 'all_leads', 'lead_management'),
    ('activities', 'task', 'lead_tasks'),
    ('activities', 'meetings', 'comm_meetings'),
    ('activities', 'follow-ups', 'lead_followups'),
    ('activities', 'calls', 'lead_calls'),
    ('activities', 'notes', 'lead_notes'),
    ('activities', 'reminders', 'activities'),
    ('communication', 'mail_inbox', 'comm_mail'),
    ('communication', 'whatsapp', 'comm_whatsapp'),
    ('communication', 'sms', 'comm_sms'),
    ('communication', 'call_logs', 'comm_calling'),
    ('communication', 'auto_dialer', 'comm_auto_dialer'),
    ('documents', 'all-documents', 'documents_attachments'),
    ('documents', 'document-builder', 'document_templates'),
    ('catalog', 'products_services', 'product_service_catalog'),
    ('catalog', 'categories', 'product_catalog'),
    ('catalog', 'settings', 'product_catalog'),
    ('field_sales', 'field-dashboard', 'field_sales_dashboard'),
    ('field_sales', 'customers', 'field_sales_customers'),
    ('field_sales', 'field-team', 'field_sales_team'),
    ('field_sales', 'gps-location-tracking', 'field_sales_gps'),
    ('field_sales', 'visits-check-in', 'field_sales_visits'),
    ('field_sales', 'route-beat-planning', 'field_sales_routes'),
    ('field_sales', 'field-attendance', 'field_sales_attendance'),
    ('field_sales', 'expense-management', 'field_sales_expenses'),
    ('field_sales', 'field-reports', 'field_sales_reports'),
    ('field_sales', 'field-force-settings', 'field_sales_settings'),
    ('healthcare_crm', 'patients', 'hc_patient_management'),
    ('healthcare_crm', 'enquiries', 'hc_patient_enquiries'),
    ('healthcare_crm', 'appointments', 'hc_appointment_management'),
    ('healthcare_crm', 'doctors', 'hc_doctor_management'),
    ('healthcare_crm', 'departments', 'hc_department_management'),
    ('healthcare_crm', 'corporate-tieups', 'hc_corporate_insurance_tieups'),
    ('healthcare_crm', 'communication', 'hc_patient_communication'),
    ('healthcare_crm', 'insurance', 'hc_insurance_tpa'),
    ('healthcare_crm', 'feedback', 'hc_feedback_complaints')
  ) AS mapping(menu_key, submenu_key, module_code)
 WHERE submenu.menu_key = mapping.menu_key
   AND submenu.submenu_key = mapping.submenu_key;

CREATE INDEX IF NOT EXISTS idx_client_navigation_menus_module_code
  ON client_navigation_menus(module_code) WHERE module_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_client_navigation_submenus_module_code
  ON client_navigation_submenus(module_code) WHERE module_code IS NOT NULL;

INSERT INTO schema_migrations (migration_name)
VALUES ('087_client_navigation_module_entitlements')
ON CONFLICT (migration_name) DO NOTHING;

COMMIT;
