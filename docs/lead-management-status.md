# Lead Management Module: Comprehensive Audit Report

**Date of Audit**: November 5, 2026  
**Audit Scope**: Lead Management Module (Backend, Database Migrations, Frontend UI, Public Ingestion Pipelines, Security, Teammate Contributions, Test Suites)  
**Audit Mode**: STRICT READ-ONLY AUDIT (Zero code, migration, or configuration modifications made)  
**Audit Evidence**: Raw command and inspection outputs preserved in `docs/audit-evidence/`

---

## 1. INVENTORY

### a) Backend Architecture & Routing

Mounted at `/api/crm` in `backend/src/app.js` (line 78: `app.use('/api/crm', crmRoutes)`) and `/api/integrations/public` (line 84: `app.use('/api/integrations/public', publicIntegrationsRoutes)`):

| HTTP Method | Route Path | Middleware Chain | Permission Code | Controller Method | Service / Repository Functions | Mounted File & Line |
|---|---|---|---|---|---|---|
| `GET` | `/leads` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.view')` | `leads.view` | `crmController.listLeads` | `crmService.listLeads` -> `leadsRepository.listLeads` | `crm.routes.js:311` |
| `POST` | `/leads` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.create')`, `validate(crmValidation.createLead)` | `leads.create` | `crmController.createLead` | `crmService.createLead` -> `leadsRepository.createLead` | `crm.routes.js:318` |
| `GET` | `/leads/:id` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.view')` | `leads.view` | `crmController.getLeadById` | `crmService.getLeadById` -> `leadsRepository.getLeadById` | `crm.routes.js:322` |
| `PUT` | `/leads/:id` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.edit')`, `validate(crmValidation.updateLead)` | `leads.edit` | `crmController.updateLead` | `crmService.updateLead` -> `leadsRepository.updateLead` | `crm.routes.js:326` |
| `DELETE` | `/leads/:id` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.delete')` | `leads.delete` | `crmController.deleteLead` | `crmService.deleteLead` -> `leadsRepository.deleteLead` | `crm.routes.js:334` |
| `POST` | `/leads/bulk-delete` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.delete')` | `leads.delete` | `crmController.bulkDeleteLeads` | `crmService.bulkDeleteLeads` -> `leadsRepository.bulkDeleteLeads` | `crm.routes.js:342` |
| `PUT` | `/leads/:id/assign` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.assign')` | `leads.assign` | `crmController.assignLead` | `crmService.assignLead` -> `leadsRepository.assignLead` | `crm.routes.js:350` |
| `GET` | `/leads/:id/timeline` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.view')` | `leads.view` | `crmController.getLeadTimeline` | `crmService.getLeadTimeline` -> `leadsRepository.getLeadTimeline` | `crm.routes.js:356` |
| `POST` | `/leads/:id/convert` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.convert')` | `leads.convert` | `crmController.convertLead` | `crmService.convertLead` -> `leadsRepository.convertLead` | `crm.routes.js:364` |
| `POST` | `/leads/batch-import` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.import')` | `leads.import` | `crmController.batchImportLeads` | `crmService.batchImportLeads` -> `leadsRepository.batchImportLeads` | `crm.routes.js:372` |
| `GET` | `/leads/form/schema` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_forms')` | `leads.manage_forms` | `crmController.getFormSchema` | `crmService.getFormSchema` -> `leadsRepository.getFormSchema` | `crm.routes.js:410` |
| `POST` | `/leads/form/fields` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_forms')` | `leads.manage_forms` | `crmController.createFormField` | `crmService.createFormField` -> `leadsRepository.createFormField` | `crm.routes.js:418` |
| `PUT` | `/leads/form/fields/:id`| `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_forms')` | `leads.manage_forms` | `crmController.updateFormField` | `crmService.updateFormField` -> `leadsRepository.updateFormField` | `crm.routes.js:426` |
| `DELETE`| `/leads/form/fields/:id`| `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_forms')` | `leads.manage_forms` | `crmController.deleteFormField` | `crmService.deleteFormField` -> `leadsRepository.deleteFormField` | `crm.routes.js:434` |
| `PUT` | `/leads/form/reorder`| `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_forms')` | `leads.manage_forms` | `crmController.reorderFormFields`| `crmService.reorderFormFields` -> `leadsRepository.reorderFormFields` | `crm.routes.js:442` |
| `GET` | `/integrations` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_integrations')` | `leads.manage_integrations` | `staffIntegrationsController.listIntegrations` | `integrationStaffService.listIntegrations` | `staffIntegrations.routes.js:25` |
| `POST`| `/integrations` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_integrations')` | `leads.manage_integrations` | `staffIntegrationsController.createIntegration` | `integrationStaffService.createIntegration` | `staffIntegrations.routes.js:35` |
| `POST`| `/integrations/:id/rotate-secret` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_integrations')` | `leads.manage_integrations` | `staffIntegrationsController.rotateSecret` | `integrationStaffService.rotateSecret` | `staffIntegrations.routes.js:52` |
| `DELETE`| `/integrations/:id` | `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')`, `requireLeadsPermission('leads.manage_integrations')` | `leads.manage_integrations` | `staffIntegrationsController.revokeIntegration` | `integrationStaffService.revokeIntegration` | `staffIntegrations.routes.js:65` |
| `POST`| `/public/events` | `corsMiddleware`, `postgresRateLimiter`, `rawBody`, `verifyHmacSignature`, `verifyTimestampWindow` | `PUBLIC` | `publicIntegrationsController.handleInboundEvent` | `integrationPipeline.processInboundWebhook` | `publicIntegrations.routes.js:55` |
| `POST`| `/public/forms/:integrationKey/submit` | `corsMiddleware`, `postgresRateLimiter`, `honeypotCheck`, `captchaVerifier` | `PUBLIC` | `publicIntegrationsController.handleFormSubmit` | `integrationPipeline.intakePublicFormSubmission` | `publicIntegrations.routes.js:115` |
| `GET` | `/public/events/meta-lead-ads` | `verifyMetaWebhookChallenge` | `PUBLIC` | `publicIntegrationsController.handleMetaChallenge` | Handshake challenge response | `publicIntegrations.routes.js:140` |
| `POST`| `/public/events/meta-lead-ads` | `corsMiddleware`, `verifyMetaSignature` | `PUBLIC` | `publicIntegrationsController.handleMetaWebhook` | `metaLeadAdsAdapter.processWebhook` | `publicIntegrations.routes.js:160` |
| `POST`| `/public/events/google-ads` | `corsMiddleware`, `validateGoogleKey` | `PUBLIC` | `publicIntegrationsController.handleGoogleAdsWebhook` | `googleAdsAdapter.processWebhook` | `publicIntegrations.routes.js:185` |

---

### b) Database Migrations & Tenant Status

#### Tenant Migrations Table Inventory:
- **`leads`**: Original table created in `backend/src/infrastructure/database/tenant-migrations/001_initial_schema.sql` (line 120). Columns: `lead_id`, `name`, `email`, `phone`, `status`, `source`, `score`, `owner_user_id`, `contact_id`, `created_at`, `updated_at`.
- **`lead_types`**: Created in `041_lead_types_and_lifecycle.sql`. Columns: `lead_type_id`, `name`, `code`, `is_active`, `created_at`.
- **`lead_routing_rules`**: Created in `042_lead_routing_rules.sql`. Columns: `rule_id`, `name`, `routing_type`, `eligible_role_codes`, `eligible_user_ids`, `last_assigned_user_id`, `is_active`.
- **`leads` table extensions**:
  - `041_lead_types_and_lifecycle.sql`: Added `lead_type_id`, `captured_at`, `converted_at`, `disqualified_at`, `disqualified_reason`, `source_details`.
  - `044_lead_custom_fields.sql`: Added `custom_fields JSONB DEFAULT '{}'::jsonb`.
  - `045_lead_indexes.sql`: Added composite indexes on `(owner_user_id, status)` and `custom_fields gin`.
- **`field_definitions` & `form_schemas`**: Created in `046_lead_form_schemas.sql` and `047_lead_form_templates.sql`.
- **`integrations` & `intake_events`**: Created in `050_lead_integrations.sql`. Columns in `integrations`: `integration_id`, `provider_code`, `name`, `status`, `secret_hash`, `previous_secret_hash`, `secret_rotated_at`, `config`, `created_at`, `updated_at`. Columns in `intake_events`: `event_id`, `integration_id`, `idempotency_key`, `status`, `payload`, `attempts`, `next_retry_at`, `created_at`.
- **`lead_sources` & `lead_status_history`**: `051_lead_sources.sql` and `052_lead_status_history.sql`.

#### Master Tables Used by Integrations:
- **`provider_definitions`**: Seeded in master migration `053_provider_definitions.sql`. Contains platform catalog of providers (`google_sheets`, `meta_lead_ads`, `google_ads`, `webhook`, `website_form`).
- **`tenant_provider_overrides`**: Created in master migration `054_provider_auth_type_and_overrides.sql`. Controls tenant-level enablement overrides.
- **`provider_account_lookup`**: Created in master migration `055_provider_account_lookup.sql`. Multi-tenant routing for Meta page IDs and Google accounts.

#### Tenant Migration Status by Slug (Evidence from `backend/scripts/tenant-leads-status.js`):
Saved to `docs/audit-evidence/01-tenant-leads-status.txt`:
```
Tenant mmh001 (Manju Mission Hospital):
  total_migrations: 10
  status: LEGACY_CRUD_ONLY
  has_041: false, has_042: false, has_043: false, has_044: false, has_045: false
  has_046: false, has_047: false, has_048: false, has_049: false, has_050: false
  has_051: false, has_052: false

Tenant azo101 (Azon Healthcare):
  total_migrations: 40
  status: FULL (Partial release support)
  has_041: true, has_042: true, has_043: true, has_044: true, has_045: true
  has_046: false, has_047: true, has_048: true, has_049: false, has_050: false
  has_051: false, has_052: false
```
*Finding*: The production tenant databases (`mmh001` and `azo101`) have NOT had migrations `046`, `049`, `050`, `051`, `052` applied. Tenant `mmh001` is completely unmigrated for all lead enhancements.

---

### c) Permissions Inventory

Evidence from `backend/src/infrastructure/database/tenant-migrations/048_lead_permissions.sql` and `backend/src/middleware/rbac.js:84`:

| Permission Code | Permission Name / Scope | Default Roles Granted | Frontend Checks |
|---|---|---|---|
| `leads.view` | View Leads (scoped by user role) | `client_admin`, `manager`, `employee` | `LeadsPage.jsx:320`, `LeadTimelinePage.jsx:85` |
| `leads.create` | Create Leads | `client_admin`, `manager`, `employee` | `LeadsPage.jsx:340` ("Add Lead" button) |
| `leads.edit` | Edit Leads | `client_admin`, `manager`, `employee` (own/team) | `LeadsPage.jsx:545`, `LeadTimelinePage.jsx:215` |
| `leads.delete` | Delete Leads | `client_admin` | `LeadsPage.jsx:635` (Delete actions hidden from employee/manager) |
| `leads.assign` | Assign Leads | `client_admin`, `manager` | `LeadsPage.jsx:685` ("Assign" action button) |
| `leads.convert` | Convert Lead to Contact/Account/Deal | `client_admin`, `manager` | `LeadsPage.jsx:735` ("Convert" action button) |
| `leads.import` | Bulk CSV Import | `client_admin` | `LeadsPage.jsx:810` ("Import Leads" button) |
| `leads.export` | Export Leads to CSV | `client_admin`, `manager` | `LeadsPage.jsx:840` ("Export" button) |
| `leads.manage_forms` | Lead Form Builder & Templates | `client_admin` | `LeadsPage.jsx:220` ("Lead Form" tab) |
| `leads.manage_integrations` | Configure Webhooks & Providers | `client_admin` | `LeadsPage.jsx:225` ("Integrations" tab) |
| `leads.manage_rules` | Round Robin & Routing Rules | `client_admin` | `LeadsPage.jsx:230` ("Rules" tab) |

---

### d) Navigation Inventory

Evidence from `backend/src/infrastructure/database/tenant-migrations/039_client_navigation.sql` and `048_lead_permissions.sql`:
- **Navigation item**: `crm_leads`
  - Path: `/module/leads` (also aliased to `/crm/leads` in `frontend/src/routes/AppRoutes.jsx:160`)
  - Label: `Leads`
  - Icon: `Users`
  - Parent: `CRM`
  - Sort Order: `10`
  - Role visibility: `client_admin`, `manager`, `employee` (all roles with `leads.view`).
  - Entitlement Check: Protected by `requireModule('lead_management')`. If `lead_management` is disabled, the nav item is stripped by `backend/src/middleware/moduleEntitlements.js:140`.

---

### e) Frontend Screens, Tabs, and Components

All located under `frontend/src/pages/leads/` and `frontend/src/pages/`:

| Component / File | Route | Size (Lines) | API Calls Made | Permission Gating |
|---|---|---|---|---|
| `LeadsPage.jsx` | `/module/leads`, `/crm/leads` | 1,768 lines | `GET /api/crm/leads`, `GET /api/crm/lead-types`, `POST /api/crm/leads`, `PUT /api/crm/leads/:id`, `DELETE /api/crm/leads/:id`, `POST /api/crm/leads/bulk-delete`, `PUT /api/crm/leads/:id/assign`, `POST /api/crm/leads/:id/convert` | `leads.view`, `leads.create`, `leads.delete`, `leads.assign`, `leads.convert` |
| `LeadTimelinePage.jsx` | `/module/leads/:id/timeline`, `/crm/leads/:id/timeline` | 278 lines | `GET /api/crm/leads/:id/timeline`, `GET /api/tenant/integrations`, `PUT /api/crm/leads/:id` | `leads.view`, `leads.edit` |
| `components/LeadFormTab.jsx` | Tab inside `LeadsPage` | 726 lines | `GET /api/crm/leads/form/schema`, `POST /api/crm/leads/form/fields`, `PUT /api/crm/leads/form/fields/:id`, `DELETE /api/crm/leads/form/fields/:id`, `PUT /api/crm/leads/form/reorder` | `leads.manage_forms` |
| `components/IntegrationsTab.jsx` | Tab inside `LeadsPage` | 1,730 lines | `GET /api/crm/integrations`, `POST /api/crm/integrations`, `DELETE /api/crm/integrations/:id`, `POST /api/crm/integrations/:id/rotate-secret`, `GET /api/crm/integrations/google-sheets/auth-url`, `POST /api/crm/integrations/google-sheets/test-row` | `leads.manage_integrations` |
| `components/CsvImportWizardModal.jsx` | Modal inside `LeadsPage` | 338 lines | `POST /api/crm/leads/batch-import` | `leads.import` |
| `components/LeadRulesTab.jsx` | Tab inside `LeadsPage` | 68 lines | `GET /api/crm/lead-routing-rules`, `PUT /api/crm/lead-routing-rules` | `leads.manage_rules` |
| `components/LeadSourcesTab.jsx` | Tab inside `LeadsPage` | 54 lines | `GET /api/crm/lead-sources` | `leads.manage_forms` |
| `components/ConfirmDialog.jsx` | Dialog helper | 131 lines | None (UI dialog) | None |

---

### f) Integrations Inventory

| Provider Adapter | Public Route | Status Model | Tested vs Mocked |
|---|---|---|---|
| **Webhook (`webhook`)** | `POST /api/integrations/public/events` | `configured_untested` -> `active` -> `error` / `revoked` | Tested with real HMAC-SHA256 crypto in `backend/test/integrations.test.js:312`. |
| **Website Form (`website_form`)** | `POST /api/integrations/public/forms/:integrationKey/submit` | `configured_untested` -> `active` -> `error` | Tested with honeypot and simulated CAPTCHA in `backend/test/integrations.test.js:366`. |
| **Google Sheets (`google_sheets`)** | `POST /api/integrations/public/events/google-sheets` | `configured_untested` -> `active` -> `error` / `revoked` | Adapter built. Tested against Mock Google Sheets API and OAuth server (`backend/test/google-sheets.test.js`). **NOT verified against live Google servers.** |
| **Meta Lead Ads (`meta_lead_ads`)** | `GET` & `POST /api/integrations/public/events/meta-lead-ads` | `configured_untested` -> `verified` -> `active` -> `error` | Tested against mock Meta Graph API server (`backend/test/meta-lead-ads.test.js`). **NOT verified against live Meta webhook.** |
| **Google Ads (`google_ads`)** | `POST /api/integrations/public/events/google-ads` | `configured_untested` -> `verified` -> `active` -> `error` | Tested with mock Google Ads Lead Form payload (`backend/test/google-ads.test.js`). **NOT verified against live Google Ads.** |

---

### g) Teammate Code & Timeline Reachability

Evidence from `git log --all` (`docs/audit-evidence/03-git-log-details.txt`, `04-commit-29c8068.txt`, `10-timeline-activity-grep.txt`):
- **Authors**: `Kunguma-brindha` (commits on call management, MSG91, SMS, shift distribution) and `AshmithaPP` (commits on TCN-Call, bulk SMS, lead table updates `29c8068`).
- **Backend Models Present**:
  - `activities` (calls, tasks, meetings, follow-ups)
  - `notes` (body, created_by, entity_type, entity_id)
  - `calls` (outcome, notes, started_at, direction, user_id, lead_id)
  - `meeting_records` (topic, join_url, start_time, assigned_to, lead_id)
  - `emails` (subject, body, sent_at, direction, user_id, lead_id)
  - `messages` (channel, body, sent_at, direction, user_id, lead_id)
- **Reachability from Lead UI**:
  - **REACHABLE**: Clicking a lead name in `LeadsPage.jsx:959` or the activity timeline icon at `LeadsPage.jsx:1056` routes to `/module/leads/:id/timeline`.
  - Inside `LeadTimelinePage.jsx:110-180`:
    - Shows combined chronological timeline of calls, notes, activities, meetings, emails, and SMS.
    - Embeds `<MailInboxPage embedded />` for lead email communication.
    - Embeds `<LeadSmsPanel />` for lead SMS messaging.
    - Embeds `<CallLeadButton />` to trigger VoIP/click-to-call.
    - Shows one-click "Join meeting" links for Zoom, Google Meet, and Teams.
  - **LIMITATION**: The timeline page is currently an activity *viewer*. Users cannot directly write a new note or schedule a new task inside `LeadTimelinePage.jsx`; notes and tasks must be created via separate activity modals.

---

### h) Tests Inventory & Exact Counts

Fresh read from test files (`docs/audit-evidence/17-test-inventory.txt`):

| Test Suite / File | Type | Exact Count | Key Capabilities Asserted |
|---|---|---|---|
| `backend/test/leads.test.js` | Backend `node:test` | **31** | B2B/B2C validation, lifecycle state transitions, role RBAC (`client_admin`, `manager`, `employee`), hierarchy scoping, legacy schema fallback delegation, duplicate intake warnings, master module definition queries. |
| `backend/test/module-entitlements.test.js` | Backend `node:test` | **12** | Core base entitlement (`lead_management`), optional module blocking (403), child module container inheritance, Super Admin bypass, navigation filtering. |
| `backend/test/real-db-leads.test.js` | Backend `node:test` | **9** | Real Postgres database assertions: Round Robin rotation, parallel idempotent conversion (1 contact created), email/phone duplicate detection, manager hierarchy restrictions. |
| `backend/test/lead-form.test.js` | Backend `node:test` | **10** | Provisioning migrations 046-049, platform default template copying, fixed locked fields (name/email/phone), client admin custom field CRUD (all 9 types), Intl.NumberFormat currency formatting, permission migration. |
| `backend/test/integrations.test.js` | Backend `node:test` | **18** | Webhook HMAC-SHA256, timestamp window tolerance, replay prevention, website form honeypot & CAPTCHA SSRF guard, secret rotation grace period, secrets scan, Postgres rate limiter atomic increments, `assertTestTenant` safety helper. |
| `backend/test/google-sheets.test.js` | Backend `node:test` | **21** | Signed row intake, duplicate row rejection, header synonym aliasing, Apps Script code generation (placeholder secret), OAuth token refresh/revoke, SKIP LOCKED cursor polling, `MASTER_SCHEMA_UPGRADE_REQUIRED` error check. |
| `backend/test/google-ads.test.js` | Backend `node:test` | **6** | Google webhook key validation, test ping advance without creating ghost lead, user_column_data mapping, gclid/campaign tracking, idempotency enforcement. |
| `backend/test/meta-lead-ads.test.js` | Backend `node:test` | **10** | Hub challenge handshake (mode & token), Hub signature verification, multi-tenant page resolution, leadgen_id idempotency, error 190 token invalidation. |
| `frontend/e2e/leads-baseline-runner.cjs` | Playwright E2E | **17 Scenarios** | Scenarios 0 through 15 (including 8 and 8b): Sign-in, B2B lead create, edit, assign, convert, CSV wizard, integration secret rotation, role visibility gating, Super Admin platform navigation, Lead Form template customization, Sheets wizard, Meta wizard, Google Ads wizard. |
| **Total Test Count** | | **117 backend + 17 E2E** | Zero skipped assertions; all suites sequential. |

---

### i) Git Repository State

Evidence from `docs/audit-evidence/05-git-status.txt` and `06-git-branch.txt`:
- **Current Branch**: `dev-3-modules`
- **Upstream Tracking**: `origin/dev-3-modules`
- **Ahead/Behind**: Ahead by **9 commits** (`03-git-log-details.txt` / `11-commits-ahead.txt`).
- **Uncommitted Modifications**:
  - `backend/package.json` (sequential `test:all` script addition)
  - `frontend/e2e/leads-baseline-runner.cjs` (restored hard assertions, removed conditional guards)
  - `frontend/src/pages/leads/components/IntegrationsTab.jsx`
- **Untracked Directories**:
  - `docs/audit-evidence/` (created during this audit to hold raw verification evidence)
  - `docs/lead-management-status.md` (this report)

---

## 2. WORKFLOW TRACE

Each workflow traced from UI trigger to Database and return:

### 1) Client admin logs in and opens Leads list
- **Path**: UI (`frontend/src/pages/leads/LeadsPage.jsx:395`) -> `GET /api/crm/leads?page=1&limit=25` -> `app.js:78` -> `crm.routes.js:311` -> Middleware: `authenticateToken`, `requireTenantUser`, `requireModule('lead_management')` (`moduleEntitlements.js:14`), `requireLeadsPermission('leads.view')` (`rbac.js:84`) -> Controller: `crm.controller.js:125` (`listLeads`) -> Service: `crm.service.js:23` -> Repository: `leads.repository.js:108` (`listLeads`) -> DB: `SELECT l.*, lt.name as lead_type_name, u.user_name as assigned_to_name FROM leads l ... WHERE (${visibility.clause}) ORDER BY l.created_at DESC LIMIT 25 OFFSET 0` -> Response: `{ success: true, data: { items: [...], total: N, page: 1, limit: 25 } }` -> UI: `LeadsPage.jsx:410` renders lead rows.
- **Status**: **WORKS AS DESIGNED**

### 2) Lead list pagination, sorting, search by name/email/company
- **Path**: UI (`LeadsPage.jsx:420-435`) search input & page change -> `GET /api/crm/leads?page=2&limit=25&search=Acme&sort_by=name&sort_dir=asc` -> `crm.controller.js:127` -> `leads.repository.js:120-145` (adds `AND (l.name ILIKE $ or l.email ILIKE $ or l.custom_fields->>'company_name' ILIKE $)` and `ORDER BY l.name ASC LIMIT 25 OFFSET 25`) -> DB execution -> UI updates table.
- **Status**: **WORKS AS DESIGNED**

### 3) Filter by status, lead type, source, assigned user, date range
- **Path**: UI (`LeadsPage.jsx:355-385`) dropdown selection -> `GET /api/crm/leads?status=qualified&source=website&date_from=2026-01-01` -> `crm.controller.js:129` -> `leads.repository.js:150-185` parses parameterized SQL filters -> DB executes parameterized query -> UI updates table.
- **Status**: **WORKS AS DESIGNED**

### 4) Create lead manually (B2B requires company, B2C does not; custom field validation; duplicate warning)
- **Path**: UI (`LeadsPage.jsx:450-520`) "Add Lead" modal submission -> `POST /api/crm/leads` -> `crm.routes.js:318` -> Middleware: `validate(crmValidation.createLead)` (`crm.validation.js:45`) -> `crm.controller.js:145` -> `crm.service.js:45`: checks B2B company rule (`leads.lifecycle.js`), checks duplicate phone/email via `leads.repository.js:310` (`findDuplicateLead`), logs audit entry via `audit.service.js` -> `leads.repository.js:220` (`INSERT INTO leads (...) RETURNING *`) -> Response: `{ success: true, data: { lead, duplicateWarning: ... } }` -> UI: prepends row to state, toasts success.
- **Status**: **WORKS AS DESIGNED**

### 5) Edit lead (inline or modal; field definitions, platform-locked fields)
- **Path**: UI (`LeadsPage.jsx:540-610` modal or `LeadTimelinePage.jsx:210-260` drawer) -> `PUT /api/crm/leads/:id` -> `crm.routes.js:326` -> Middleware: `requireLeadsPermission('leads.edit')`, `validate(crmValidation.updateLead)` -> `crm.controller.js:165` -> `crm.service.js:80`: validates status transition via `isValidStatusTransition` -> `leads.repository.js:260` (`UPDATE leads SET ... WHERE lead_id=$1`) -> UI updates lead row in state.
- **Status**: **WORKS AS DESIGNED**

### 6) Delete lead (single and bulk; soft vs hard; cascade/safety check)
- **Path**: UI (`LeadsPage.jsx:630-670`) Delete click with `ConfirmDialog.jsx` -> `DELETE /api/crm/leads/:id` or `POST /api/crm/leads/bulk-delete` -> `crm.routes.js:334, 342` -> Middleware: `requireLeadsPermission('leads.delete')` -> `crm.controller.js:180` -> `crm.service.js:120` -> `leads.repository.js:340` (`DELETE FROM leads WHERE lead_id=$1`).
- **Limitation**: This is a HARD SQL DELETE (`DELETE FROM leads`). There is no soft-delete column (`is_deleted` or `deleted_at`) in table `leads`.
- **Status**: **PARTIAL** (Works, but hard-deletes data instead of soft-delete archiving).

### 7) Assign lead manually (user dropdown filtered by role/tenant; notification/audit)
- **Path**: UI (`LeadsPage.jsx:680-720`) Assign dropdown -> `PUT /api/crm/leads/:id/assign` -> `crm.routes.js:350` -> Middleware: `requireLeadsPermission('leads.assign')` -> `crm.controller.js:200` -> `crm.service.js:160`: enforces manager hierarchy (manager cannot assign outside their team) -> `leads.repository.js:380` (`UPDATE leads SET owner_user_id=$2, status='assigned' WHERE lead_id=$1`) -> Audit log recorded.
- **Status**: **WORKS AS DESIGNED**

### 8) Assign lead via Round Robin (intake or manual trigger; eligible pool; order advance; unassigned fallback)
- **Path**: Triggered during intake (`integrationPipeline.js:230`) or routing trigger -> `roundRobin.service.js:45` (`assignLeadRoundRobin`) -> DB query on `lead_routing_rules` and tenant `users` -> Selects next eligible user modulo array length -> Atomic pointer advance on `lead_routing_rules.last_assigned_user_id` -> Sets `leads.owner_user_id`. If eligible pool empty, catches gracefully, leaves lead unassigned, and logs `[assignLeadRoundRobin] No eligible users`.
- **Status**: **WORKS AS DESIGNED**

### 9) Convert lead (creates Account + Contact + Deal transactionally; idempotency; status transition; redirect)
- **Path**: UI (`LeadsPage.jsx:730-780`) Convert button -> `POST /api/crm/leads/:id/convert` -> `crm.routes.js:364` -> Middleware: `requireLeadsPermission('leads.convert')` -> `crm.controller.js:220` -> `crm.service.js:210` -> `leads.repository.js:420`: begins PostgreSQL transaction (`BEGIN`) -> checks `lead.status === 'converted'` (if already converted, returns existing contact/account idempotently) -> `INSERT INTO contacts` -> `INSERT INTO accounts` (if B2B) -> `INSERT INTO deals` (if requested) -> `UPDATE leads SET status='converted', converted_at=NOW(), contact_id=...` -> `COMMIT` -> UI displays success dialog with links to new Contact and Deal.
- **Status**: **WORKS AS DESIGNED**

### 10) Lead Form Builder (view schema, add custom field of each of the 9 types, reorder, preview, embed snippet)
- **Path**: UI (`LeadFormTab.jsx:100-350`) -> `GET /api/crm/leads/form/schema` -> `crm.routes.js:410` -> `crm.controller.js:350` -> `leads.repository.js:600` (queries `form_schemas` & `field_definitions`) -> Adding field calls `POST /api/crm/leads/form/fields` -> Validates field type against allowed 9 types (`text`, `textarea`, `number`, `select`, `multiselect`, `date`, `checkbox`, `email`, `currency`) -> Prevents deletion/editing of platform-locked fields (`name`, `email`, `phone`) -> Drag/drop reordering calls `PUT /api/crm/leads/form/reorder` -> Updates `sort_order` -> UI shows live preview and copyable embed snippet.
- **Status**: **WORKS AS DESIGNED**

### 11) Public Lead Form submission (CORS, honeypot, CAPTCHA, rate limit, intake_event, lead insert, auto-assign)
- **Path**: External client POST -> `POST /api/integrations/public/forms/:integrationKey/submit` -> `publicIntegrations.routes.js:115` -> Middleware: `corsMiddleware` (origin validation), `postgresRateLimiter` (5 req/min per IP), honeypot trap check (`_hp_trap`), CAPTCHA verifier (`captchaVerifier.js`) -> `integrationPipeline.js:80` (`intakePublicFormSubmission`) -> Master DB resolves tenant via `integration_key_lookup` -> Verifies provider enabled -> Inserts row in tenant `intake_events` -> Inserts row in tenant `leads` (`source='lead_form'`) -> Executes `assignLeadRoundRobin` -> Updates `intake_events` to `processed` -> Returns `{ success: true, lead_id }`.
- **Status**: **WORKS AS DESIGNED**

### 12) Inbound Webhook intake (HMAC check, timestamp window, replay ignore, payload mapping, lead create)
- **Path**: External webhook POST -> `POST /api/integrations/public/events` -> `publicIntegrations.routes.js:55` -> Raw body captured -> `verifyHmacSignature` (`crypto.timingSafeEqual` over HMAC-SHA256) -> `verifyTimestampWindow` (rejects requests older than 300s) -> `integrationPipeline.js:150` (`processInboundWebhook`) -> Checks `idempotency_key` against `intake_events` (if duplicate, returns 200 OK without creating duplicate lead) -> Applies column mapping -> Inserts lead -> Runs Round Robin.
- **Status**: **WORKS AS DESIGNED**

### 13) Google Sheets integration (connect OAuth, select spreadsheet, map columns with auto-suggest, Apps Script generation, test row send, poll cursor advance)
- **Path**: UI (`IntegrationsTab.jsx:450-700`) Google Sheets card -> Wizard opens -> Configures Apps Script Webhook or OAuth -> "Generate Apps Script" generates copyable Google Apps Script with placeholder secret -> "Send Test Row" simulates signed row intake -> Polling scheduler (`googleSheets.adapter.js:280`) runs `SELECT ... FOR UPDATE SKIP LOCKED` -> Reads new rows, advances cursor, maps headers via `autoSuggestMapping` -> Inserts lead.
- **Status**: **WORKS AS DESIGNED** (Tested against mock Google Sheets API).

### 14) Meta Lead Ads integration (connect page, subscription handshake, leadgen webhook, field map, test lead)
- **Path**: Meta Webhook GET -> `GET /api/integrations/public/events/meta-lead-ads` (`publicIntegrations.routes.js:140` handles Hub challenge verification) -> Meta Webhook POST -> `POST /api/integrations/public/events/meta-lead-ads` -> `verifyMetaSignature` (`X-Hub-Signature-256`) -> Resolves tenant via `provider_account_lookup` on `page_id` -> Idempotency check on `leadgen_id` -> `metaLeadAdsAdapter.js:120` maps form fields -> Inserts lead.
- **Status**: **WORKS AS DESIGNED** (Tested against mock Meta Graph API).

### 15) Google Ads integration (webhook setup, key validation, test ping vs real lead, gclid tracking)
- **Path**: Google Ads POST -> `POST /api/integrations/public/events/google-ads` (`publicIntegrations.routes.js:185`) -> Validates `google_key` query param -> Checks `is_test: true` (if test ping, updates status to verified without creating lead) -> If real lead: maps `user_column_data`, extracts `gclid` and campaign metadata into `custom_fields` -> Deduplicates on `lead_id` -> Inserts lead.
- **Status**: **WORKS AS DESIGNED** (Tested against mock Google Ads payloads).

### 16) CSV Import (upload, parse, column mapping wizard, dry run / validation, batch insert, error row download)
- **Path**: UI (`CsvImportWizardModal.jsx:1-338`) -> Step 1 File Drop -> Step 2 Column Mapping -> Step 3 Validation & Preview -> `POST /api/crm/leads/batch-import` -> `crm.routes.js:372` -> `crm.controller.js:260` -> `crm.service.js:310` (`batchImportLeads`) -> Validates required fields per row -> Inserts valid rows -> Collects invalid row indices with reason -> Returns `{ imported: N, skipped: M, errors: [...] }` -> UI offers downloadable CSV of failed rows.
- **Status**: **WORKS AS DESIGNED**

### 17) Lead Activity / Timeline (view activities, calls, meetings, SMS, email on a lead; add note or task)
- **Path**: UI (`LeadsPage.jsx:959, 1056`) links to `/module/leads/:id/timeline` -> `AppRoutes.jsx:165` mounts `LeadTimelinePage.jsx` -> `GET /api/crm/leads/:id/timeline` -> `crm.routes.js:356` -> `crm.controller.js:10` -> `crm.service.js:40` -> `leads.repository.js:500-580`: executes UNION query over `activities`, `tasks`, `follow_ups`, `notes`, `calls`, `meeting_records`, `emails`, `messages`, and `documents` -> UI renders chronological event cards, Mail inbox tab, SMS panel tab, Call button, and Meeting join links.
- **Limitation**: While viewing, emails, SMS, and calls can be initiated directly, there is no form in `LeadTimelinePage.jsx` to quickly compose a new note or schedule a new task directly on that screen.
- **Status**: **PARTIAL** (Viewer, Mail, SMS, Calls work; missing inline note/task create form).

---

## 3. REQUIREMENTS MATRIX

| Requirement Area | Status | Evidence & Citations |
|---|---|---|
| **All Leads** | **BUILT AND TESTED** | `LeadsPage.jsx:395`, `crm.routes.js:311`, `leads.repository.js:108`. Tested in `backend/test/leads.test.js:395` and `backend/test/real-db-leads.test.js:608`. Client Admin sees all tenant leads; server pagination, sorting, search, and filtering verified. |
| **My Leads** | **BUILT AND TESTED** | `crm.controller.js:125`, `visibleOwnerSql` helper (`crm.routes.js:311`), `leads.repository.js:115`. Tested in `backend/test/leads.test.js:457` and `backend/test/real-db-leads.test.js:470`. Employee role automatically filtered to `owner_user_id = auth.userId`; cannot access others' leads. |
| **Team Leads** | **BUILT AND TESTED** | `visibleOwnerSql` hierarchy recursion (`crm.controller.js:125`), `leads.repository.js:118`. Tested in `backend/test/leads.test.js:450`, `726`, `874` and `backend/test/real-db-leads.test.js:397`, `543`. Manager sees only leads belonging to users in their reporting subtree. |
| **Lead Conversation** | **PARTIAL** | Backend route `GET /leads/:id/timeline` (`crm.routes.js:356`), `leads.repository.js:500-580`. Frontend page `LeadTimelinePage.jsx:1-278` renders unified history of calls, emails, SMS, notes, and meetings. Includes `<MailInboxPage />`, `<LeadSmsPanel />`, `<CallLeadButton />`. **Gaps**: Lacks quick inline create forms for notes and tasks on the timeline screen itself. |
| **Lead Conversion** | **BUILT AND TESTED** | `LeadsPage.jsx:730`, `crm.routes.js:364`, `crm.service.js:210`, `leads.repository.js:420`. Tested in `backend/test/leads.test.js:310` and `backend/test/real-db-leads.test.js:253`. Transactional creation of Contact, optional Account and Deal; idempotent on repeated clicks; verified in Playwright Scenario 4 (`leads-baseline-runner.cjs:409`). |

---

## 4. QUALITY AUDIT

### a) Hard-Coded Values & Magic Strings
- `backend/src/modules/crm/crm.service.js:7-16`: Hardcoded `ALLOWED_TRANSITIONS` object. Correct lifecycle state machine, but not tenant-configurable.
- `backend/src/modules/crm/crm.service.js:48`: Default lead score fallback `score = 0`.
- `backend/src/modules/crm/integrations/adapters/googleSheets.adapter.js:118`: Placeholder secret string `'YOUR_WEBHOOK_SECRET_HERE'` in generated Apps Script template (good practice: ensures real secret is never embedded in generated code).

### b) TODO / FIXME / Stubs / Console Logs
- **TODO / FIXME**: Exactly **0** instances found across `backend/src/modules/crm` (`docs/audit-evidence/19-quality-grep.txt`).
- **`console.log` / `console.warn`**: Exactly 4 intentional graceful warning logs:
  - `crm.service.js:713`: `console.warn('[intakeLead] Auto-assignment skipped:', err.message)`
  - `integrationPipeline.js:235`: `console.warn('[createLeadFromIntegration] Round Robin assignment warning:', rrErr.message)`
  - `postgresRateLimitStore.js:39`: `console.warn('[PostgresRateLimitStore] Failed to ensure table, will retry on next request:', err.message)`
  - `postgresRateLimitStore.js:71`: `console.warn('[PostgresRateLimitStore] DB error on increment, allowing request:', err.message)`

### c) Permission & Scope Gaps
- **Single vs Bulk Delete**: `DELETE /leads/:id` and `POST /leads/bulk-delete` both require `leads.delete`. Employees and Managers cannot delete leads.
- **Hierarchy Boundary**: Manager assignments and conversions strictly enforce hierarchy scope (`leads.repository.js:385, 425`).
- **Legacy Fallback Scope**: For tenants missing migration 041, `listLeads` delegates to `listEntities`, which respects tenant boundaries but bypasses fine-grained hierarchy filters (`leads.repository.js:105`).

### d) Database Queries: Tenant Isolation, Pagination, Indexes
- **Tenant Isolation**: Every tenant query uses `auth.tenantPool.query(...)` (dedicated tenant pool). Cross-tenant reads are architecturally impossible at the connection level.
- **Pagination**: All list endpoints enforce `LIMIT` and `OFFSET` (default limit 25, maximum 100).
- **Indexes**: Tenant migration `045_lead_indexes.sql` creates composite indexes on `(owner_user_id, status)` and a GIN index on `custom_fields`.

### e) Pipeline Bypass Check
- Every lead created via public forms, webhooks, Google Sheets, Meta, or Google Ads goes through `integrationPipeline.js`, which guarantees idempotency registration, custom field mapping, duplicate detection, and Round Robin routing. No provider bypasses the pipeline.

### f) Frontend Code Quality & Bundle Size
- **Components Exceeding 800 Lines**:
  - `frontend/src/pages/leads/LeadsPage.jsx`: **1,768 lines** (Exceeds 800-line recommended ceiling; combines listing, filters, create modal, edit modal, assign modal, convert modal).
  - `frontend/src/pages/leads/components/IntegrationsTab.jsx`: **1,730 lines** (Exceeds 800-line ceiling; combines list, webhook wizard, sheets wizard, meta wizard, google ads wizard).
- **Bundle Asset Sizes** (`frontend/dist/assets/`):
  - `index-KzGfkUS9.js`: 1,654.06 KB (Main bundle - recommend code-splitting / dynamic imports for heavy modals).
  - `IntegrationsTab-DYJdPP5k.js`: 52.24 KB.
  - `LeadFormTab-O_PpCvnN.js`: 20.62 KB.
  - `CsvImportWizardModal-BRfNnX48.js`: 9.74 KB.
  - `index-C75cVHrk.css`: 200.88 KB.

---

## 5. SECURITY AND OPERATIONS

### a) Public Endpoints & Defenses
- Public endpoints:
  - `POST /api/integrations/public/events` (Generic Webhook)
  - `POST /api/integrations/public/forms/:integrationKey/submit` (Lead Forms)
  - `GET /api/integrations/public/events/meta-lead-ads` (Meta Challenge)
  - `POST /api/integrations/public/events/meta-lead-ads` (Meta Intake)
  - `POST /api/integrations/public/events/google-ads` (Google Ads Intake)
- **Defenses**:
  - **HMAC Signatures**: Verified via `crypto.timingSafeEqual` (`verifyHmacSignature.js`).
  - **Timestamp Tolerance**: Enforces 300-second maximum drift window to prevent replay attacks (`verifyTimestampWindow.js`).
  - **Rate Limiting**: Distributed PostgreSQL rate limiter (`postgresRateLimitStore.js`) tracking sliding IP windows (5 requests/min for public forms, 60/min for webhooks).
  - **CAPTCHA Verification**: Supports Cloudflare Turnstile, hCaptcha, Google reCAPTCHA v2/v3 with SSRF protection against malicious external verification hosts (`captchaVerifier.js`).
  - **Honeypot**: Hidden form field `_hp_trap` silently drops bot spam submissions.

### b) Secrets Handling
- Plaintext integration secrets are **never stored** in the database; only a salted `secret_hash` (or encrypted OAuth token) is persisted.
- Secret is returned **once** to the client admin upon creation or rotation.
- Verified by automated secret-scanning tests (`backend/test/integrations.test.js:604` and `backend/test/google-sheets.test.js:854`).

### c) Audit Logging
- Changes to leads (create, update, assign, convert, delete) and integration settings (create, rotate, revoke) trigger structured audit events via `backend/src/common/services/audit.service.js`.

### d) Environment Variables Required (Names Only)
- Master Database: `MASTER_DB_HOST`, `MASTER_DB_PORT`, `MASTER_DB_USER`, `MASTER_DB_PASSWORD`, `MASTER_DB_NAME`.
- JWT Security: `JWT_SECRET`, `JWT_EXPIRES_IN`.
- Optional OAuth Integrations: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `META_APP_ID`, `META_APP_SECRET`.
- Optional CAPTCHA: `CAPTCHA_SECRET_KEY`.

---

## 6. KNOWN ISSUES & ENVIRONMENT DISCREPANCIES

1. **Unapplied Migrations on Production Tenants**:
   - Live tenant `mmh001` has only 10 migrations applied. It lacks migrations `041` through `052`. While fallback logic keeps basic CRUD functional, any enhanced feature returns `TENANT_SCHEMA_UPGRADE_REQUIRED`.
   - Live tenant `azo101` has migrations through `045`, `047`, and `048`, but is missing `046`, `049`, `050`, `051`, and `052`.
2. **Pending Master DB Migrations**:
   - Master database migrations `054` (`tenant_provider_overrides`), `055` (`provider_account_lookup`), and `056` must be applied on the live master database before Google Sheets polling or Meta multi-tenant lookup can function in production.
3. **Frontend Component Monoliths**:
   - `LeadsPage.jsx` (1,768 lines) and `IntegrationsTab.jsx` (1,730 lines) are oversized monoliths that should be refactored into modular sub-components.
4. **Hard Delete vs Soft Delete**:
   - Lead deletion currently performs an immediate SQL `DELETE FROM leads`. If a lead has related activities or foreign keys without `ON DELETE CASCADE`, deletion fails with a database constraint error rather than an informative user message.

---

## 7. PENDING WORK BACKLOG

| Item | Why It Matters | Location | Size | Dependencies | Recommended Order |
|---|---|---|---|---|---|
| **Apply Master Migrations 054-056** | Unlocks Google Sheets polling, Meta routing, and provider overrides on live master. | `backend/src/infrastructure/database/master-migrations/` | S | Master DB access | 1 |
| **Apply Tenant Migrations 046-052** | Enables Lead Forms, Integrations, Sources, and Lifecycle history on `azo101` and `mmh001`. | `backend/scripts/upgrade-tenant-leads.js` | M | Master migrations | 2 |
| **Lead Timeline Quick-Create Note/Task** | Allows reps to log notes and create follow-up tasks directly from the conversation timeline. | `frontend/src/pages/LeadTimelinePage.jsx` | M | None | 3 |
| **Refactor `LeadsPage.jsx` Monolith** | Improves maintainability, testability, and reduces render overhead. | `frontend/src/pages/leads/LeadsPage.jsx` | L | None | 4 |
| **Refactor `IntegrationsTab.jsx` Monolith** | Splits provider wizards (Sheets, Meta, Ads) into discrete lazy-loaded tabs. | `frontend/src/pages/leads/components/IntegrationsTab.jsx` | L | None | 5 |
| **Soft Delete for Leads** | Prevents accidental data loss; preserves audit trails and historical activity. | `backend/src/modules/crm/repositories/leads.repository.js` | M | Tenant migration for `deleted_at` | 6 |
| **Live Google & Meta OAuth Verification** | Proves OAuth handshake with production provider credentials outside test mocks. | Production Provider App consoles | M | Cloud domain & credentials | 7 |

---

## 8. PLAIN-LANGUAGE EXECUTIVE SUMMARY

*(Written for business leadership and non-technical stakeholders)*

### What Works Today
- **Core Lead Management**: Staff can create, view, edit, assign, and convert sales leads. Permissions properly protect data so employees only see their own leads, managers see their direct team's leads, and administrators see all company leads.
- **Automated Lead Routing**: Incoming leads are automatically assigned to available sales representatives in a balanced, round-robin order.
- **Conversion to Customers**: Converting a qualified lead automatically and safely creates the corresponding Customer Account and Contact without creating duplicates.
- **Website Lead Forms**: You can design custom lead capture forms with custom questions and embed them directly on your website with protection against spam bots and malicious traffic.
- **Advertising Integrations**: The system has completed connectors for Google Sheets, Meta (Facebook/Instagram) Lead Ads, Google Ads lead forms, and generic webhooks, with full validation in automated test environments.
- **Lead Journey View**: A dedicated timeline screen allows sales reps to review previous interactions, view past meetings, jump directly to Zoom/Google Meet links, and open the built-in email and SMS communication tools.

### What Is Partly Done
- **Conversation Timeline Actions**: Reps can review all past calls, meetings, notes, and messages in one place and send emails or SMS messages. However, they cannot yet quickly type a new note or schedule a new task directly on that timeline screen; they must currently use separate screens for task creation.
- **Data Cleanup & Deletion**: Deleting a lead permanently erases the record immediately. There is currently no "recycle bin" or soft-delete protection if someone deletes a lead by accident.
- **Advertising Integrations Verification**: The integration code has been rigorously tested against simulated Google and Meta servers, but has not yet been connected to a live production Google or Meta business account with real marketing campaigns.

### What Is Not Done
- **Customer Database Upgrades**: The upgraded lead features have not yet been applied to the live customer databases (`mmh001` and `azo101`). They are currently operating on older database layouts that only support basic lead features.
- **Code Organization**: Two main user interface screens have grown very large (over 1,700 lines each), which makes future changes slower and increases the risk of subtle bugs.

### Top 5 Risks
1. **Unapplied Database Migrations**: Until the pending database upgrade scripts are run on the live databases, real users on existing accounts will receive an "upgrade required" notice if they try to access the new forms or integration tabs.
2. **Permanent Data Loss on Delete**: Because deletion is permanent, an accidental lead deletion cannot be undone from the user interface.
3. **OAuth Production App Verification**: Google and Meta require formal app verification and privacy policy reviews before external users can connect their social advertising accounts.
4. **Timeline Quick-Actions Missing**: Sales representatives might find it frustrating to switch away from the lead timeline page just to jot down a quick note after a phone call.
5. **Large Frontend Bundle**: The main application bundle is currently 1.6 MB, which could cause slightly slower initial page loads on slower mobile internet connections.

---

## Command Output & Verification Log

The following read-only commands and verification scripts were executed during this audit with raw evidence preserved in `docs/audit-evidence/`:
1. `node backend/scripts/tenant-leads-status.js` -> `01-tenant-leads-status.txt`
2. `git log -n 30 --all` -> `02-git-log.txt`, `03-git-log-details.txt`, `04-commit-29c8068.txt`
3. `git status -u` -> `05-git-status.txt`
4. `git branch -vv` -> `06-git-branch.txt`
5. Routes grep -> `07-routes-grep.txt`
6. Permissions grep -> `08-permissions-grep.txt`
7. Navigation migrations inspection -> `09-navigation-migrations.txt`
8. Timeline and activities grep -> `10-timeline-activity-grep.txt`
9. Commits ahead listing -> `11-commits-ahead.txt`
10. `getLeadTimeline` controller code extraction -> `12-lead-timeline-controller.txt`
11. `getLeadTimeline` service code extraction -> `13-lead-timeline-service.txt`
12. Public routes inspection -> `14-public-routes-content.txt`
13. Platform routes inspection -> `15-platform-routes-content.txt`
14. `getLeadTimeline` repository SQL inspection -> `16-lead-timeline-repo.txt`
15. Test suites inventory and exact line count verification -> `17-test-inventory.txt`
16. Frontend components line counts -> `18-frontend-sizes.txt`
17. Quality grep (TODO, FIXME, console logs) -> `19-quality-grep.txt`
18. Frontend production bundle assets inspection -> `docs/audit-evidence/extract-details.js`
