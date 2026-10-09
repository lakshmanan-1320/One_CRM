-- ============================================================================
-- Migration 020: Complete Master Catalogue Hierarchy
-- Description:
--   Establishes the approved 21 parent containers and 110 child capabilities
--   (131 active commercial records) across BASE, COMMON, and INDUSTRY.
--   Preserves all 48 existing UUIDs and all 72 existing tenant_features records.
--   Isolates 2 legacy records (lead_qualification, test_module) under LEGACY.
--   Contains strict validation assertions and rolls back upon any discrepancy.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- STEP 1: PRE-CHECK — Verify existing database baseline
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_initial_count INT;
  v_initial_tf INT;
BEGIN
  SELECT count(*) INTO v_initial_count FROM public.module_definitions;
  SELECT count(*) INTO v_initial_tf FROM public.tenant_features;

  IF v_initial_count != 48 THEN
    RAISE EXCEPTION 'Pre-check failed: Expected exactly 48 existing module_definitions rows, found %', v_initial_count;
  END IF;

  IF v_initial_tf != 72 THEN
    RAISE EXCEPTION 'Pre-check failed: Expected exactly 72 existing tenant_features rows, found %', v_initial_tf;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- STEP 2: LEGACY ISOLATION
-- Mark non-catalogue records as inactive and categorize as LEGACY
-- ----------------------------------------------------------------------------
UPDATE public.module_definitions
SET
  category_code = 'LEGACY',
  active = false,
  parent_id = NULL,
  updated_at = NOW()
WHERE code IN ('lead_qualification', 'test_module');

-- ----------------------------------------------------------------------------
-- STEP 3: UPDATE EXISTING COMMERCIAL PARENT CONTAINERS
-- Standardize names and ensure parent_id is NULL for reused parent containers
-- ----------------------------------------------------------------------------
UPDATE public.module_definitions
SET name = 'Lead Management', category_code = 'BASE', is_core = true, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'lead_management';

UPDATE public.module_definitions
SET name = 'Contacts & Accounts', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'contacts_accounts';

UPDATE public.module_definitions
SET name = 'Activities', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'activities';

UPDATE public.module_definitions
SET name = 'Sales Pipeline', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'sales_pipeline';

UPDATE public.module_definitions
SET name = 'Products & Services', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'product_catalog';

UPDATE public.module_definitions
SET name = 'Quotations', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'quotation_management';

UPDATE public.module_definitions
SET name = 'Proposals', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'proposal_management';

UPDATE public.module_definitions
SET name = 'Automation', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'sales_automation';

UPDATE public.module_definitions
SET name = 'Reports & Analytics', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'sales_reports';

UPDATE public.module_definitions
SET name = 'AI Assistant', category_code = 'COMMON', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'ai_sales_assistant';

UPDATE public.module_definitions
SET name = 'Field Force Management', category_code = 'INDUSTRY', is_core = false, active = true, parent_id = NULL, updated_at = NOW()
WHERE code = 'field_sales';

-- ----------------------------------------------------------------------------
-- STEP 4: INSERT MISSING PARENT CONTAINERS (10 Parents: 4 Common, 6 Industry)
-- ----------------------------------------------------------------------------
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order, configuration)
VALUES
  -- Missing COMMON Parents (4)
  (gen_random_uuid(), 'Calendar & Meetings', 'calendar_meetings', 'Calendar and meetings management', 'core', 'COMMON', false, true, NULL, 30, '{"industries":["all"]}'::jsonb),
  (gen_random_uuid(), 'Communication', 'communication', 'Multi-channel communication suite', 'core', 'COMMON', false, true, NULL, 40, '{"industries":["all"]}'::jsonb),
  (gen_random_uuid(), 'Documents', 'documents', 'Document management and templates', 'core', 'COMMON', false, true, NULL, 50, '{"industries":["all"]}'::jsonb),
  (gen_random_uuid(), 'Notifications', 'notifications', 'System and user notifications', 'core', 'COMMON', false, true, NULL, 120, '{"industries":["all"]}'::jsonb),

  -- Missing INDUSTRY Parents (6)
  (gen_random_uuid(), 'Sales Operations', 'sales_operations', 'Sales operations and targets management', 'industry', 'INDUSTRY', false, true, NULL, 200, '{"industries":["sales","sales_operations"]}'::jsonb),
  (gen_random_uuid(), 'Education Management', 'education_management', 'Complete education and student lifecycle management', 'industry', 'INDUSTRY', false, true, NULL, 210, '{"industries":["education"]}'::jsonb),
  (gen_random_uuid(), 'Software / IT Business', 'software_it_business', 'Software and IT service delivery management', 'industry', 'INDUSTRY', false, true, NULL, 220, '{"industries":["software","technology"]}'::jsonb),
  (gen_random_uuid(), 'Healthcare CRM', 'healthcare_crm', 'Healthcare patient and clinical relationship management', 'industry', 'INDUSTRY', false, true, NULL, 230, '{"industries":["healthcare"]}'::jsonb),
  (gen_random_uuid(), 'Banking', 'banking', 'Banking products, accounts, and retail operations', 'industry', 'INDUSTRY', false, true, NULL, 240, '{"industries":["banking"]}'::jsonb),
  (gen_random_uuid(), 'BFSI', 'bfsi', 'Banking, Financial Services, and Insurance operations', 'industry', 'INDUSTRY', false, true, NULL, 250, '{"industries":["bfsi","insurance","finance"]}'::jsonb);

-- ----------------------------------------------------------------------------
-- STEP 5: RE-PARENT AND UPDATE APPROVED EXISTING CHILD RECORDS
-- ----------------------------------------------------------------------------

-- Under BASE: Lead Management
UPDATE public.module_definitions
SET name = 'Lead Status Lifecycle', active = true, updated_at = NOW()
WHERE code = 'lead_statuses';

UPDATE public.module_definitions
SET name = 'Notes / History', active = true, updated_at = NOW()
WHERE code = 'lead_notes';

-- Under COMMON: Sales Pipeline
UPDATE public.module_definitions
SET
  parent_id = (SELECT id FROM public.module_definitions WHERE code = 'sales_pipeline' LIMIT 1),
  category_code = 'COMMON',
  active = true,
  updated_at = NOW()
WHERE code = 'opportunity_management';

-- Under COMMON: Products & Services (product_catalog)
UPDATE public.module_definitions
SET
  parent_id = (SELECT id FROM public.module_definitions WHERE code = 'product_catalog' LIMIT 1),
  category_code = 'COMMON',
  active = true,
  updated_at = NOW()
WHERE code = 'pricing_discounts';

-- Under INDUSTRY: Sales Operations
UPDATE public.module_definitions
SET
  name = 'Sales Targets',
  parent_id = (SELECT id FROM public.module_definitions WHERE code = 'sales_operations' LIMIT 1),
  category_code = 'INDUSTRY',
  active = true,
  updated_at = NOW()
WHERE code = 'team_targets';

-- Under INDUSTRY: Education Management (10 existing Education records)
UPDATE public.module_definitions
SET
  parent_id = (SELECT id FROM public.module_definitions WHERE code = 'education_management' LIMIT 1),
  category_code = 'INDUSTRY',
  active = true,
  updated_at = NOW()
WHERE code IN (
  'student_management',
  'student_lead_management',
  'course_management',
  'enrollment_batch',
  'applications',
  'counseling',
  'academic_history',
  'academic_year_intake',
  'parent_guardian_management',
  'campus_management'
);

-- Under INDUSTRY: Banking (10 existing Banking records)
UPDATE public.module_definitions
SET
  parent_id = (SELECT id FROM public.module_definitions WHERE code = 'banking' LIMIT 1),
  category_code = 'INDUSTRY',
  active = true,
  updated_at = NOW()
WHERE code IN (
  'banking_customer_management',
  'kyc_management',
  'account_management',
  'banking_product_management',
  'loan_management',
  'card_management',
  'customer_onboarding',
  'service_requests',
  'complaint_management',
  'product_recommendations'
);

-- Ensure existing Field Sales children are active under field_sales
UPDATE public.module_definitions
SET category_code = 'INDUSTRY', active = true, updated_at = NOW()
WHERE code IN ('field_sales_gps', 'field_sales_visits', 'field_sales_routes');

-- ----------------------------------------------------------------------------
-- STEP 6: INSERT MISSING APPROVED CHILDREN (75 Records)
-- ----------------------------------------------------------------------------

-- A. BASE: Lead Management (3 missing children: Leads, Lead Scoring, Lead Conversion)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Leads', 'lead_records', 'Lead record management', 'core', 'BASE', false, true, (SELECT id FROM public.module_definitions WHERE code = 'lead_management' LIMIT 1), 2),
  (gen_random_uuid(), 'Lead Scoring', 'lead_scoring', 'Rule-based lead qualification and scoring', 'core', 'BASE', false, true, (SELECT id FROM public.module_definitions WHERE code = 'lead_management' LIMIT 1), 7),
  (gen_random_uuid(), 'Lead Conversion', 'lead_conversion', 'Lead conversion into accounts, contacts, and deals', 'core', 'BASE', false, true, (SELECT id FROM public.module_definitions WHERE code = 'lead_management' LIMIT 1), 12);

-- B. COMMON Children (27 missing children)
-- Contacts & Accounts (2)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Contacts', 'contacts', 'Contact person directory', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'contacts_accounts' LIMIT 1), 1),
  (gen_random_uuid(), 'Accounts / Companies', 'accounts_companies', 'Business accounts and corporate directory', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'contacts_accounts' LIMIT 1), 2);

-- Activities (5)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Tasks', 'activity_tasks', 'Activity task management', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'activities' LIMIT 1), 1),
  (gen_random_uuid(), 'Calls', 'activity_calls', 'Activity phone calls log', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'activities' LIMIT 1), 2),
  (gen_random_uuid(), 'Follow-ups', 'activity_followups', 'Scheduled follow-up tracking', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'activities' LIMIT 1), 3),
  (gen_random_uuid(), 'Notes', 'activity_notes', 'Meeting and general notes', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'activities' LIMIT 1), 4),
  (gen_random_uuid(), 'Reminders', 'activity_reminders', 'Task and schedule reminders', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'activities' LIMIT 1), 5);

-- Calendar & Meetings (2)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Calendar', 'calendar', 'Calendar view and event scheduling', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'calendar_meetings' LIMIT 1), 1),
  (gen_random_uuid(), 'Meetings & Events', 'meetings_events', 'Meetings and event management', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'calendar_meetings' LIMIT 1), 2);

-- Communication (4)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Email', 'comm_email', 'Email communication integration', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'communication' LIMIT 1), 1),
  (gen_random_uuid(), 'SMS', 'comm_sms', 'SMS messaging integration', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'communication' LIMIT 1), 2),
  (gen_random_uuid(), 'WhatsApp', 'comm_whatsapp', 'WhatsApp messaging integration', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'communication' LIMIT 1), 3),
  (gen_random_uuid(), 'Internal Chat', 'comm_internal_chat', 'Team collaboration and internal chat', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'communication' LIMIT 1), 4);

-- Documents (2)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Documents & Attachments', 'documents_attachments', 'Document repository and file attachments', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'documents' LIMIT 1), 1),
  (gen_random_uuid(), 'Document Templates', 'document_templates', 'Standardized document templates', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'documents' LIMIT 1), 2);

-- Sales Pipeline (1)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Pipeline Timeline / Stages', 'pipeline_timeline_stages', 'Sales pipeline deal stages and timeline view', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_pipeline' LIMIT 1), 2);

-- Products & Services (1)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Product & Service Catalogue', 'product_service_catalog', 'Product catalog and service master definitions', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'product_catalog' LIMIT 1), 1);

-- Quotations (1)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Quotation Templates', 'quotation_templates', 'Quotation layout templates and generator', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'quotation_management' LIMIT 1), 1);

-- Proposals (1)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Proposal Templates', 'proposal_templates', 'Proposal builder and document templates', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'proposal_management' LIMIT 1), 1);

-- Automation (2)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Workflow Rules & Triggers', 'workflow_rules_triggers', 'Automated workflow rules and event triggers', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_automation' LIMIT 1), 1),
  (gen_random_uuid(), 'Assignment Rules', 'assignment_rules', 'Automated lead and ticket assignment rules', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_automation' LIMIT 1), 2);

-- Reports & Analytics (3)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Sales & Pipeline Reports', 'sales_pipeline_reports', 'Sales performance and pipeline conversion reports', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_reports' LIMIT 1), 1),
  (gen_random_uuid(), 'Activity Reports', 'activity_reports', 'Team calls, tasks, and follow-up reports', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_reports' LIMIT 1), 2),
  (gen_random_uuid(), 'Custom Reports / Exports', 'custom_reports_exports', 'Custom report builder and data exports', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_reports' LIMIT 1), 3);

-- Notifications (2)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'In-App Notifications', 'in_app_notifications', 'In-app bell notifications and real-time alerts', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'notifications' LIMIT 1), 1),
  (gen_random_uuid(), 'Email Notifications', 'email_notifications', 'System email notifications and alerts', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'notifications' LIMIT 1), 2);

-- AI Assistant (3)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'AI Lead / Deal Insights', 'ai_lead_deal_insights', 'Predictive lead scoring and opportunity deal health', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'ai_sales_assistant' LIMIT 1), 1),
  (gen_random_uuid(), 'Meeting / Call Summaries', 'ai_meeting_summaries', 'Automated call transcripts and meeting summaries', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'ai_sales_assistant' LIMIT 1), 2),
  (gen_random_uuid(), 'Email Assistance', 'ai_email_assistance', 'AI-assisted smart draft replies and suggestions', 'core', 'COMMON', false, true, (SELECT id FROM public.module_definitions WHERE code = 'ai_sales_assistant' LIMIT 1), 3);

-- C. INDUSTRY Children (43 missing children)
-- Sales Operations (4 missing)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Orders Management', 'orders_management', 'Sales orders and fulfillment tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_operations' LIMIT 1), 1),
  (gen_random_uuid(), 'Sales Forecast', 'sales_forecast', 'Revenue forecasting and sales projections', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_operations' LIMIT 1), 3),
  (gen_random_uuid(), 'Sales Performance', 'sales_performance', 'Rep performance and KPI leaderboards', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_operations' LIMIT 1), 4),
  (gen_random_uuid(), 'Commission Tracking', 'commission_tracking', 'Sales commission calculations and payouts', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'sales_operations' LIMIT 1), 5);

-- Field Force Management (1 missing: Field Attendance & Expenses)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Field Attendance & Expenses', 'field_attendance_expenses', 'Field agent attendance and expense claim filing', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'field_sales' LIMIT 1), 4);

-- Education Management (5 missing)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Program Management', 'program_management', 'Academic programs and degree curriculum master', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'education_management' LIMIT 1), 4),
  (gen_random_uuid(), 'Admission Management', 'admission_management', 'Student admissions and enrollment processing', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'education_management' LIMIT 1), 7),
  (gen_random_uuid(), 'Student Attendance', 'student_attendance', 'Classroom student attendance logging and tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'education_management' LIMIT 1), 13),
  (gen_random_uuid(), 'Fee Management', 'fee_management', 'Tuition fee structures, invoices, and payments', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'education_management' LIMIT 1), 14),
  (gen_random_uuid(), 'Student Communication', 'student_communication', 'Student notices, SMS circulars, and messaging', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'education_management' LIMIT 1), 15);

-- Software / IT Business (7 missing)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Client Accounts', 'it_client_accounts', 'IT client accounts and organizational profiles', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'software_it_business' LIMIT 1), 1),
  (gen_random_uuid(), 'Project Management', 'it_project_management', 'Software delivery project tracking and planning', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'software_it_business' LIMIT 1), 2),
  (gen_random_uuid(), 'Project Milestones / Deliverables', 'it_project_milestones', 'Sprint deliverables and payment milestone tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'software_it_business' LIMIT 1), 3),
  (gen_random_uuid(), 'Support / SLA Tickets', 'it_support_sla_tickets', 'Customer incident support and SLA compliance tickets', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'software_it_business' LIMIT 1), 4),
  (gen_random_uuid(), 'Contracts', 'it_contracts', 'Master services agreements and software contracts', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'software_it_business' LIMIT 1), 5),
  (gen_random_uuid(), 'Renewals', 'it_renewals', 'Software subscription and annual maintenance renewals', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'software_it_business' LIMIT 1), 6),
  (gen_random_uuid(), 'Client Success', 'it_client_success', 'Account health scoring and client retention tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'software_it_business' LIMIT 1), 7);

-- Healthcare CRM (10 missing)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Patient Management', 'hc_patient_management', 'Patient registration and master medical records', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 1),
  (gen_random_uuid(), 'Patient Enquiries', 'hc_patient_enquiries', 'OPD inquiries and prospective patient tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 2),
  (gen_random_uuid(), 'Appointment Management', 'hc_appointment_management', 'Clinical consultation and doctor appointment scheduling', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 3),
  (gen_random_uuid(), 'Doctor Management', 'hc_doctor_management', 'Doctor roster, specialties, and OPD availability schedules', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 4),
  (gen_random_uuid(), 'Department Management', 'hc_department_management', 'Hospital clinical departments and specialization units', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 5),
  (gen_random_uuid(), 'Referral Management', 'hc_referral_management', 'Doctor and partner hospital patient referrals', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 6),
  (gen_random_uuid(), 'Corporate / Insurance Tie-ups', 'hc_corporate_insurance_tieups', 'Corporate wellness packages and insurer agreements', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 7),
  (gen_random_uuid(), 'Patient Communication', 'hc_patient_communication', 'Patient appointment SMS, reminders, and discharge alerts', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 8),
  (gen_random_uuid(), 'Insurance / TPA', 'hc_insurance_tpa', 'Third-party administrator and cashless claims processing', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 9),
  (gen_random_uuid(), 'Feedback & Complaints', 'hc_feedback_complaints', 'Patient clinical feedback and grievance handling', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'healthcare_crm' LIMIT 1), 10);

-- Banking (2 missing: Application Management, Relationship Management)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Application Management', 'banking_applications', 'Retail banking account and credit applications', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'banking' LIMIT 1), 5),
  (gen_random_uuid(), 'Relationship Management', 'banking_relationship_management', 'Dedicated bank branch relationship manager assignments', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'banking' LIMIT 1), 12);

-- BFSI (14 missing)
INSERT INTO public.module_definitions (id, name, code, description, module_type, category_code, is_core, active, parent_id, sort_order)
VALUES
  (gen_random_uuid(), 'Customer Management', 'bfsi_customer_management', 'BFSI customer master and financial profiles', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 1),
  (gen_random_uuid(), 'KYC / Verification', 'bfsi_kyc_verification', 'AML and biometric KYC verification workflows', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 2),
  (gen_random_uuid(), 'Financial Product Management', 'bfsi_financial_product_management', 'Mutual funds, fixed deposits, and credit products', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 3),
  (gen_random_uuid(), 'Applications', 'bfsi_applications', 'Loan and insurance customer applications', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 4),
  (gen_random_uuid(), 'Loan / Finance Management', 'bfsi_loan_finance_management', 'Retail and corporate loan origination and servicing', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 5),
  (gen_random_uuid(), 'Insurance Management', 'bfsi_insurance_management', 'Life, general, and health insurance policy management', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 6),
  (gen_random_uuid(), 'Policy Management', 'bfsi_policy_management', 'Policy lifecycle, endorsements, and policy renewals', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 7),
  (gen_random_uuid(), 'Claims Management', 'bfsi_claims_management', 'Insurance claims settlement and assessment tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 8),
  (gen_random_uuid(), 'Premium Management', 'bfsi_premium_management', 'Premium collection schedules, reminders, and auto-debit', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 9),
  (gen_random_uuid(), 'Collections', 'bfsi_collections', 'Debt collections, recovery queues, and payment tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 10),
  (gen_random_uuid(), 'Service Requests', 'bfsi_service_requests', 'Financial customer service requests and account operations', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 11),
  (gen_random_uuid(), 'Complaint Management', 'bfsi_complaint_management', 'Regulatory complaints and customer grievance redressal', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 12),
  (gen_random_uuid(), 'Customer Onboarding', 'bfsi_customer_onboarding', 'Digital customer onboarding and e-sign workflows', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 13),
  (gen_random_uuid(), 'Relationship Management', 'bfsi_relationship_management', 'Wealth manager and portfolio relationship tracking', 'industry', 'INDUSTRY', false, true, (SELECT id FROM public.module_definitions WHERE code = 'bfsi' LIMIT 1), 14);

-- ----------------------------------------------------------------------------
-- STEP 7: STRICT INTEGRITY ASSERTIONS
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_total_count INT;
  v_active_count INT;
  v_legacy_count INT;
  v_parents_count INT;
  v_children_count INT;
  v_orphaned_children INT;
  v_tf_count INT;
  v_broken_tf_fks INT;
  v_dup_codes INT;
BEGIN
  -- 1. Check duplicate codes
  SELECT count(*) - count(DISTINCT code) INTO v_dup_codes FROM public.module_definitions;
  IF v_dup_codes > 0 THEN
    RAISE EXCEPTION 'Assertion failed: Found % duplicate codes in module_definitions', v_dup_codes;
  END IF;

  -- 2. Check total records
  SELECT count(*) INTO v_total_count FROM public.module_definitions;
  IF v_total_count != 133 THEN
    RAISE EXCEPTION 'Assertion failed: Expected exactly 133 rows in module_definitions, found %', v_total_count;
  END IF;

  -- 3. Check active commercial records
  SELECT count(*) INTO v_active_count FROM public.module_definitions WHERE active = true;
  IF v_active_count != 131 THEN
    RAISE EXCEPTION 'Assertion failed: Expected exactly 131 active commercial records, found %', v_active_count;
  END IF;

  -- 4. Check legacy records
  SELECT count(*) INTO v_legacy_count FROM public.module_definitions WHERE category_code = 'LEGACY';
  IF v_legacy_count != 2 THEN
    RAISE EXCEPTION 'Assertion failed: Expected exactly 2 legacy records, found %', v_legacy_count;
  END IF;

  -- 5. Check approved active parent containers count
  SELECT count(*) INTO v_parents_count FROM public.module_definitions WHERE active = true AND parent_id IS NULL;
  IF v_parents_count != 21 THEN
    RAISE EXCEPTION 'Assertion failed: Expected exactly 21 active parent containers, found %', v_parents_count;
  END IF;

  -- 6. Check approved active child capabilities count
  SELECT count(*) INTO v_children_count FROM public.module_definitions WHERE active = true AND parent_id IS NOT NULL;
  IF v_children_count != 110 THEN
    RAISE EXCEPTION 'Assertion failed: Expected exactly 110 active child capabilities, found %', v_children_count;
  END IF;

  -- 7. Check for any broken parent foreign keys
  SELECT count(*) INTO v_orphaned_children
  FROM public.module_definitions m
  WHERE m.parent_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.module_definitions p WHERE p.id = m.parent_id);

  IF v_orphaned_children > 0 THEN
    RAISE EXCEPTION 'Assertion failed: Found % child modules with invalid parent_id references', v_orphaned_children;
  END IF;

  -- 8. Check tenant_features preservation
  SELECT count(*) INTO v_tf_count FROM public.tenant_features;
  IF v_tf_count != 72 THEN
    RAISE EXCEPTION 'Assertion failed: Expected exactly 72 tenant_features rows preserved, found %', v_tf_count;
  END IF;

  -- 9. Check tenant_features foreign keys
  SELECT count(*) INTO v_broken_tf_fks
  FROM public.tenant_features tf
  WHERE NOT EXISTS (SELECT 1 FROM public.module_definitions m WHERE m.id = tf.module_id);

  IF v_broken_tf_fks > 0 THEN
    RAISE EXCEPTION 'Assertion failed: Found % tenant_features rows with invalid module_id references', v_broken_tf_fks;
  END IF;

  RAISE NOTICE 'Migration 020 integrity check passed successfully: 133 total rows, 131 active commercial (21 parents, 110 children), 2 legacy, 72 intact tenant_features.';
END $$;

COMMIT;
