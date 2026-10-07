-- Seed the platform module catalogue.
-- Existing module records are preserved; missing records are inserted.

INSERT INTO public.module_definitions
    (code, name, description, module_type, active, configuration)
VALUES
    ('activities', 'Activities', 'Tasks, calls, meetings and follow-ups.', 'common', TRUE, '{}'),
    ('ai_sales_assistant', 'AI Sales Assistant', 'AI-assisted lead scoring, opportunity insights and meeting, call and email assistance.', 'common', TRUE, '{}'),
    ('contacts_accounts', 'Contacts & Accounts', 'Contact and account profiles, ownership and relationship history.', 'common', TRUE, '{}'),
    ('field_sales', 'Field Sales', 'Sales representatives, customer visits, planning and check-ins.', 'common', TRUE, '{}'),
    ('lead_management', 'Lead Management', 'Lead capture, sources, campaigns, imports and duplicate detection.', 'common', TRUE, '{}'),
    ('lead_qualification', 'Lead Qualification', 'Qualification status, customer needs, budget and purchase timeline.', 'common', TRUE, '{}'),
    ('opportunity_management', 'Opportunity Management', 'Sales opportunities, stages, estimated value and next actions.', 'common', TRUE, '{}'),
    ('pricing_discounts', 'Pricing & Discounts', 'Price lists, discount rules and approvals.', 'common', TRUE, '{}'),
    ('product_catalog', 'Product & Service Catalog', 'Products, services, SKU and pricing details.', 'common', TRUE, '{}'),
    ('proposal_management', 'Proposal Management', 'Proposal content, scope, deliverables, attachments and approvals.', 'common', TRUE, '{}'),
    ('quotation_management', 'Quotation Management', 'Quotes, products, pricing, PDF and status tracking.', 'common', TRUE, '{}'),
    ('sales_reports', 'Reports & Sales Intelligence', 'Pipeline, conversion, sales and performance insights.', 'common', TRUE, '{}'),
    ('sales_automation', 'Sales Automation', 'Automated workflows and sales sequences.', 'common', TRUE, '{}'),
    ('sales_pipeline', 'Sales Pipeline', 'Track sales progress from prospect through won or lost.', 'common', TRUE, '{}'),
    ('team_targets', 'Team & Targets', 'Team performance, sales targets and territory management.', 'common', TRUE, '{}'),

    ('academic_history', 'Academic History', 'Previous institutions, qualifications, marks and grades.', 'industry', TRUE, '{"industries":["education"]}'),
    ('academic_year_intake', 'Academic Year & Intake', 'Academic dates, intake periods and application deadlines.', 'industry', TRUE, '{"industries":["education"]}'),
    ('applications', 'Applications', 'Application forms, documents, verification and status.', 'industry', TRUE, '{"industries":["education"]}'),
    ('campus_management', 'Campus Management', 'Campus details, courses, capacity and staff.', 'industry', TRUE, '{"industries":["education"]}'),
    ('counseling', 'Counseling', 'Counseling interactions, outcomes and follow-ups.', 'industry', TRUE, '{"industries":["education"]}'),
    ('course_management', 'Course Management', 'Course offerings, intake, capacity and availability.', 'industry', TRUE, '{"industries":["education"]}'),
    ('enrollment_batch', 'Enrollment & Batch', 'Student enrollment, roll numbers, batches and status.', 'industry', TRUE, '{"industries":["education"]}'),
    ('parent_guardian_management', 'Parent/Guardian Management', 'Guardian profiles and student relationships.', 'industry', TRUE, '{"industries":["education"]}'),
    ('student_lead_management', 'Student Lead Management', 'Prospective students, interested courses, campus and counselor assignment.', 'industry', TRUE, '{"industries":["education"]}'),
    ('student_management', 'Student Management', 'Student profiles, academic information and status.', 'industry', TRUE, '{"industries":["education"]}'),

    ('account_management', 'Account Management', 'Account requests, accounts, holders and nominees.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('banking_customer_management', 'Banking Customer Management', 'Individual and business customer profiles and relationships.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('banking_product_management', 'Banking Product Management', 'Banking products including accounts, deposits, cards and loans.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('card_management', 'Cards', 'Card requests, activation, replacement and block/unblock requests.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('complaint_management', 'Complaint Management', 'Complaints, priority, SLA, escalation and resolution.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('customer_onboarding', 'Customer Onboarding', 'Registration, document collection, verification and approval.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('kyc_management', 'KYC Management', 'Identity and address documents, verification and review dates.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('loan_management', 'Loan Management', 'Loan leads, applications, assessment, approval and disbursement.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('product_recommendations', 'Product Recommendations', 'Product recommendations based on customer profile and configured rules.', 'industry', TRUE, '{"industries":["banking"]}'),
    ('service_requests', 'Service Requests', 'Customer service requests such as statements and profile updates.', 'industry', TRUE, '{"industries":["banking"]}')
ON CONFLICT (code) DO NOTHING;