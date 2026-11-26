BEGIN;

CREATE TABLE IF NOT EXISTS healthcare_department_categories (
  category_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_code VARCHAR(40) NOT NULL UNIQUE,
  category_name VARCHAR(120) NOT NULL UNIQUE,
  description TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO healthcare_department_categories(category_code,category_name,description)
VALUES
  ('CARDIOLOGY','Cardiology','Heart and cardiovascular care.'),
  ('ORTHOPEDICS','Orthopedics','Bone, joint, and musculoskeletal care.'),
  ('NEUROLOGY','Neurology','Brain, spine, and nervous system care.'),
  ('PEDIATRICS','Pediatrics','Medical care for infants, children, and adolescents.'),
  ('GENERAL_MEDICINE','General Medicine','Diagnosis and treatment of common adult health conditions.'),
  ('GENERAL_SURGERY','General Surgery','Surgical evaluation and treatment.'),
  ('GYNECOLOGY','Gynecology','Women’s reproductive and gynecological care.'),
  ('OBSTETRICS','Obstetrics','Pregnancy, childbirth, and postpartum care.'),
  ('DERMATOLOGY','Dermatology','Skin, hair, and nail care.'),
  ('ENT','ENT','Ear, nose, and throat care.'),
  ('OPHTHALMOLOGY','Ophthalmology','Eye and vision care.'),
  ('ONCOLOGY','Oncology','Cancer diagnosis and treatment.'),
  ('UROLOGY','Urology','Urinary tract and male reproductive health.'),
  ('DENTISTRY','Dentistry','Oral and dental care.'),
  ('PSYCHIATRY','Psychiatry','Mental health assessment and treatment.')
ON CONFLICT (category_code) DO NOTHING;

ALTER TABLE healthcare_departments
  ADD COLUMN IF NOT EXISTS department_category_id UUID
    REFERENCES healthcare_department_categories(category_id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_healthcare_departments_category
  ON healthcare_departments(department_category_id) WHERE department_category_id IS NOT NULL;

INSERT INTO client_navigation_submenus
  (menu_key,submenu_key,submenu_label,submenu_path,sort_order,is_active,module_code)
VALUES ('healthcare_crm','settings','Settings','/module/healthcare/settings',11,true,'hc_department_management')
ON CONFLICT (menu_key,submenu_key) DO UPDATE SET
  submenu_label=EXCLUDED.submenu_label,submenu_path=EXCLUDED.submenu_path,
  sort_order=EXCLUDED.sort_order,is_active=true,module_code=EXCLUDED.module_code;

COMMIT;
