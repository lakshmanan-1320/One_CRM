# API map by panel

## Super Admin
Dashboard, Client Management, Subscription & Billing, Global User Management, Industry Module Management, Reports/Analytics, System Settings/Audit, Support/Tickets.

Implemented routes: `/api/dashboard`, `/api/platform/*`.

## Client Admin
Dashboard, Leads, Contacts, Accounts, Deals/Opportunities, Industry Modules, Activities, Calendar foundation, Team Management, Reports foundation, Company/Role/Feature settings.

Implemented routes: `/api/dashboard`, `/api/crm/*`, `/api/users/*`, `/api/tenant/*`, `/api/industry/*`.

## Manager
Dashboard, Leads, Contacts, Accounts, Deals, Industry Modules, Activities, Team Management, Reports foundation.

Visibility is recursive from `reports_to_user_id` and controlled by `role_permissions.scope`.

## Employee
Dashboard, My Leads, My Contacts, My Deals, My Activities, My Reports.

Visibility defaults to `own` when the employee role has own-scoped permissions.
